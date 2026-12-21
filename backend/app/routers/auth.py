from datetime import datetime, timedelta, timezone as dt_timezone
from typing import Optional
import logging
import re
import secrets
import zoneinfo
import bcrypt
import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, update
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.dependencies import CurrentUser, create_access_token, get_current_user
from app.models.course import Course
from app.models.institution import Institution, InstitutionMembership
from app.models.institution_auth import (
    EmailChangeApproval,
    InstitutionAccessRequest,
    InstitutionApprovedEmail,
    PasswordlessAuthChallenge,
    UserEmailChangeRequest,
)
from app.models.student_profile import StudentProfile
from app.models.notification import NotificationPrefs
from app.models.study_task import StudyTask
from app.models.time_block import TimeBlock
from app.models.user import User
from app.models.user_preference import UserPreference
from app.schemas.auth import (
    AuthResponseData,
    ChangePasswordRequest,
    DeleteAccountRequest,
    ExportDataResponse,
    ForgotPasswordRequest,
    MessageData,
    OAuthGoogleRequest,
    OAuthMicrosoftRequest,
    PublicInstitutionOut,
    ResendVerificationRequest,
    ResetPasswordRequest,
    UserLogin,
    UserProfileData,
    UserProfileUpdate,
    UserRegister,
    VerifyEmailRequest,
)
from app.schemas.institution_auth import (
    AccessRequestCreateIn,
    EmailChangeApprovalItemOut,
    EmailChangeRequestCreateIn,
    EmailChangeRequestOut,
    EmailChangeVerifyIn,
    GoogleLinkConfirmIn,
    GoogleLinkRequestIn,
    InstitutionSelectIn,
    PasswordlessRequestIn,
    PasswordlessVerifyIn,
)
from app.schemas.common import DataResponse
from app.services.audit import record_audit_log
from app.services.captcha_service import verify_captcha_token
from app.services.email_verification import (
    EMAIL_CHANGE_PURPOSE,
    PASSWORDLESS_PURPOSE,
    generate_short_token_and_otp,
    generate_verification_token,
    hash_purpose_token,
    hash_verification_token,
    send_email_change_verification_email,
    send_passwordless_login_email,
    send_verification_link,
    verification_delivery_available,
    verify_otp_hash,
)
from app.services.institution_auth import (
    RESEND_COOLDOWN_SECONDS,
    check_institution_email_policy,
    check_resend_cooldown,
    find_eligible_institutions,
    get_active_institution_by_id_or_code,
    normalize_email,
    provision_institutional_user_access,
    record_resend_cooldown,
)
from app.services.oauth_service import (
    verify_google_id_token,
    verify_microsoft_token,
)
from app.services.rate_limiter import rate_limit
from app.services.password_recovery import delivery_available, send_reset_link

router = APIRouter(prefix="/auth", tags=["Auth"])



def validate_password_strength(password: str) -> None:
    if len(password.encode("utf-8")) > 72:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "invalid_password", "message": "Password must be at most 72 UTF-8 bytes"},
        )
    if len(password) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "invalid_password",
                "message": "Password must be at least 8 characters long",
            },
        )
    if not re.search(r"[A-Z]", password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "invalid_password",
                "message": "Password must contain at least one uppercase letter",
            },
        )
    if not re.search(r"\d", password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "invalid_password",
                "message": "Password must contain at least one number",
            },
        )


def validate_iana_timezone(tz: Optional[str]) -> None:
    if tz is None or tz == "":
        return
    if tz not in zoneinfo.available_timezones():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "validation_error",
                "message": f"'{tz}' is not a valid IANA timezone string",
            },
        )


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except Exception:
        return False


@router.post("/register", response_model=DataResponse[AuthResponseData])
async def register(
    body: UserRegister,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(5, 60, "register")),
):
    """
    Register a new student user account in the database.
    Validates password complexity (8+ chars, 1 uppercase, 1 number),
    validates IANA timezone, verifies email uniqueness (409 on duplicate),
    hashes password with bcrypt, and returns JWT access token.
    """
    await verify_captcha_token(body.captcha_token, request.client.host if request.client else None)
    validate_password_strength(body.password)
    validate_iana_timezone(body.timezone)

    if body.weekly_work_hour_limit <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "validation_error",
                "message": "weekly_work_hour_limit must be greater than 0",
            },
        )

    # Check if email already exists
    normalized_email = body.email.lower()
    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "email_exists",
                "message": "Email already registered",
            },
        )

    hashed = hash_password(body.password)
    new_user = User(
        name=normalized_email.split("@")[0],
        email=normalized_email,
        password_hash=hashed,
        timezone=body.timezone,
        weekly_work_hour_limit=body.weekly_work_hour_limit,
        minimum_transition_minutes=body.minimum_transition_minutes if body.minimum_transition_minutes is not None else 15,
        email_verified=False,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    verification_sent = False
    msg = "Account created. Please verify your email address before signing in."
    if verification_delivery_available():
        raw_token, token_hash, expires_at = generate_verification_token()
        try:
            send_verification_link(new_user.email, raw_token)
        except Exception:
            logging.getLogger(__name__).exception("Email verification delivery failed on signup")
            msg = "Account created, but we could not send the verification email right now. Please try resending verification."
        else:
            new_user.email_verification_token_hash = token_hash
            new_user.email_verification_expires_at = expires_at
            new_user.email_verification_sent_at = datetime.now(dt_timezone.utc)
            db.commit()
            db.refresh(new_user)
            verification_sent = True
            msg = "Account created. Check your email for a verification link before signing in."
    else:
        msg = "Account created. Email verification is required before signing in, and email delivery is not configured on this server."

    record_audit_log(
        db=db,
        user_id=new_user.id,
        action="USER_REGISTERED",
        entity_type="user",
        entity_id=new_user.id,
        description="New unverified account registered",
        request=request,
    )
    if verification_sent:
        record_audit_log(
            db=db,
            user_id=new_user.id,
            action="EMAIL_VERIFICATION_SENT",
            entity_type="user",
            entity_id=new_user.id,
            description="Initial email ownership verification link sent",
            request=request,
        )

    return DataResponse(
        data=AuthResponseData(
            user_id=new_user.id,
            email=new_user.email,
            token=None,
            timezone=new_user.timezone,
            display_name=new_user.display_name or new_user.name,
            avatar_url=new_user.avatar_url,
            institution_id=None,
            institution_role=None,
            email_verified=False,
            verification_required=True,
            verification_email_sent=verification_sent,
            message=msg,
        )
    )


@router.post("/login", response_model=DataResponse[AuthResponseData])
async def login(
    body: UserLogin,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(10, 60, "login")),
):
    """
    Authenticate user with email or institution-assigned enrollment/roll number and password.
    Returns JWT access token with 7-day expiration and verified database role.
    """
    await verify_captcha_token(body.captcha_token, request.client.host if request.client else None)

    raw_identifier = body.identifier or body.email
    if not raw_identifier or not str(raw_identifier).strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "unauthorized",
                "message": "Invalid login details",
            },
            headers={"WWW-Authenticate": "Bearer"},
        )

    clean_identifier = str(raw_identifier).strip()
    is_email = "@" in clean_identifier

    user = None
    target_institution_id = body.institution_id
    verified_membership = None

    if is_email:
        # Standard email authentication (Students, Professors, Admins, Standalone users)
        normalized_email = clean_identifier.lower()
        user = db.query(User).filter(func.lower(User.email) == normalized_email).first()
        if not user or not user.password_hash or not verify_password(body.password, user.password_hash):
            if user:
                record_audit_log(
                    db=db,
                    user_id=user.id,
                    action="LOGIN_FAILED",
                    entity_type="user",
                    entity_id=user.id,
                    description="Failed login attempt (incorrect credentials)",
                    request=request,
                )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "unauthorized",
                    "message": "Invalid login details",
                },
                headers={"WWW-Authenticate": "Bearer"},
            )

        if user.deleted_at is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "unauthorized",
                    "message": "Invalid login details",
                },
                headers={"WWW-Authenticate": "Bearer"},
            )

        # Retrieve verified database membership
        membership_query = (
            db.query(InstitutionMembership)
            .join(Institution, Institution.id == InstitutionMembership.institution_id)
            .filter(
                InstitutionMembership.user_id == user.id,
                InstitutionMembership.deleted_at.is_(None),
                InstitutionMembership.status == "active",
                Institution.deleted_at.is_(None),
                Institution.is_active.is_(True),
            )
        )
        if target_institution_id:
            membership_query = membership_query.filter(InstitutionMembership.institution_id == target_institution_id)
        elif body.institution_code:
            inst = db.query(Institution).filter(
                func.lower(Institution.code) == body.institution_code.strip().lower(),
                Institution.deleted_at.is_(None),
                Institution.is_active.is_(True),
            ).first()
            if inst:
                membership_query = membership_query.filter(InstitutionMembership.institution_id == inst.id)

        verified_membership = membership_query.first()

        # Reject disabled/inactive/unauthorized institution accounts
        total_memberships_count = db.query(InstitutionMembership).filter(
            InstitutionMembership.user_id == user.id
        ).count()
        if total_memberships_count > 0 and not verified_membership:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "unauthorized",
                    "message": "Invalid login details",
                },
                headers={"WWW-Authenticate": "Bearer"},
            )

    else:
        # Enrollment / roll number authentication (Students only)
        # 1. Resolve institution context
        resolved_inst_id = target_institution_id
        if not resolved_inst_id and body.institution_code:
            inst = db.query(Institution).filter(
                func.lower(Institution.code) == body.institution_code.strip().lower(),
                Institution.deleted_at.is_(None),
                Institution.is_active.is_(True),
            ).first()
            if not inst:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail={
                        "code": "unauthorized",
                        "message": "Invalid login details",
                    },
                    headers={"WWW-Authenticate": "Bearer"},
                )
            resolved_inst_id = inst.id

        if not resolved_inst_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "institution_selection_required", "message": "Please select your university."},
            )

        # 2. Verify student profile in the resolved institution
        student_profile = (
            db.query(StudentProfile)
            .join(Institution, StudentProfile.institution_id == Institution.id)
            .filter(
                StudentProfile.institution_id == resolved_inst_id,
                StudentProfile.student_number == clean_identifier,
                StudentProfile.deleted_at.is_(None),
                StudentProfile.status == "active",
                Institution.deleted_at.is_(None),
                Institution.is_active.is_(True),
            )
            .first()
        )
        if not student_profile:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "unauthorized",
                    "message": "Invalid login details",
                },
                headers={"WWW-Authenticate": "Bearer"},
            )

        user = db.query(User).filter(User.id == student_profile.user_id).first()
        if not user or user.deleted_at is not None or not user.password_hash or not verify_password(body.password, user.password_hash):
            if user:
                record_audit_log(
                    db=db,
                    user_id=user.id,
                    action="LOGIN_FAILED",
                    entity_type="user",
                    entity_id=user.id,
                    description="Failed login attempt with enrollment number (incorrect credentials)",
                    request=request,
                )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "unauthorized",
                    "message": "Invalid login details",
                },
                headers={"WWW-Authenticate": "Bearer"},
            )

        # 3. Verify institution membership
        verified_membership = (
            db.query(InstitutionMembership)
            .filter(
                InstitutionMembership.user_id == user.id,
                InstitutionMembership.institution_id == resolved_inst_id,
                InstitutionMembership.deleted_at.is_(None),
                InstitutionMembership.status == "active",
            )
            .first()
        )
        if not verified_membership or verified_membership.role != "student":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "unauthorized",
                    "message": "Invalid login details",
                },
                headers={"WWW-Authenticate": "Bearer"},
            )

    if not getattr(user, "email_verified", True):
        record_audit_log(
            db=db,
            user_id=user.id,
            action="LOGIN_BLOCKED_UNVERIFIED",
            entity_type="user",
            entity_id=user.id,
            description="Login blocked because email ownership is not verified",
            request=request,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "email_not_verified",
                "message": "Please verify your email address before signing in.",
            },
        )

    token = create_access_token(user_id=user.id, email=user.email, session_version=user.session_version)
    record_audit_log(
        db=db,
        user_id=user.id,
        action="LOGIN_SUCCESS",
        entity_type="user",
        entity_id=user.id,
        description=f"User successfully authenticated via {'email' if is_email else 'enrollment number'}",
        request=request,
    )

    return DataResponse(
        data=AuthResponseData(
            user_id=user.id,
            email=user.email,
            timezone=user.timezone,
            token=token,
            display_name=user.display_name or user.name,
            avatar_url=user.avatar_url,
            institution_id=verified_membership.institution_id if verified_membership else None,
            institution_role=verified_membership.role if verified_membership else None,
        )
    )


@router.post("/verify-email", response_model=DataResponse[MessageData])
async def verify_email(
    body: VerifyEmailRequest,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(10, 60, "verify_email")),
):
    """
    Validate and atomically consume a single-use email verification token.
    """
    clean_token = (body.token or "").strip()
    if len(clean_token) < 16:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "invalid_token", "message": "Invalid or already used verification link."},
        )

    token_hash = hash_verification_token(clean_token)
    candidate = (
        db.query(User)
        .filter(
            User.email_verification_token_hash == token_hash,
            User.deleted_at.is_(None),
        )
        .first()
    )
    if not candidate:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "invalid_token", "message": "Invalid or already used verification link."},
        )

    now = datetime.now(dt_timezone.utc)
    expires_at = candidate.email_verification_expires_at
    if expires_at is not None and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=dt_timezone.utc)
    if expires_at is None or expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "verification_token_expired",
                "message": "This verification link has expired. Request a new verification email.",
            },
        )

    changed = db.execute(
        update(User)
        .where(
            User.id == candidate.id,
            User.email_verification_token_hash == token_hash,
            User.deleted_at.is_(None),
            User.email_verification_expires_at.is_not(None),
        )
        .values(
            email_verified=True,
            email_verified_at=now,
            email_verification_token_hash=None,
            email_verification_expires_at=None,
        )
    )
    if changed.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "invalid_token", "message": "Invalid or already used verification link."},
        )
    db.commit()

    record_audit_log(
        db=db,
        user_id=candidate.id,
        action="EMAIL_VERIFIED",
        entity_type="user",
        entity_id=candidate.id,
        description="User email ownership verified via single-use link",
        request=request,
    )

    return DataResponse(
        data=MessageData(message="Email verified successfully. You can now sign in.")
    )


@router.post("/resend-verification", response_model=DataResponse[MessageData])
async def resend_verification(
    body: ResendVerificationRequest,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(3, 60, "resend_verification")),
):
    """
    Resend a single-use email verification link without leaking whether an email exists.
    Fails explicitly if email delivery is unavailable or fails.
    """
    if body.captcha_token or settings.CAPTCHA_ENFORCE:
        await verify_captcha_token(body.captcha_token, request.client.host if request.client else None)

    if not verification_delivery_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "service_not_configured",
                "message": "Email verification delivery is not configured on this server.",
            },
        )

    normalized_email = body.email.strip().lower()
    user = (
        db.query(User)
        .filter(
            func.lower(User.email) == normalized_email,
            User.deleted_at.is_(None),
        )
        .first()
    )

    if user and not getattr(user, "email_verified", True):
        now = datetime.now(dt_timezone.utc)
        last_sent = user.email_verification_sent_at
        if last_sent is not None and last_sent.tzinfo is None:
            last_sent = last_sent.replace(tzinfo=dt_timezone.utc)

        if last_sent is None or (now - last_sent).total_seconds() >= 60:
            raw_token, token_hash, expires_at = generate_verification_token()
            try:
                send_verification_link(user.email, raw_token)
            except Exception:
                logging.getLogger(__name__).exception("Email verification delivery failed on resend")
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail={
                        "code": "email_delivery_failed",
                        "message": "Unable to send verification email right now. Please try again later.",
                    },
                )
            user.email_verification_token_hash = token_hash
            user.email_verification_expires_at = expires_at
            user.email_verification_sent_at = now
            db.commit()
            record_audit_log(
                db=db,
                user_id=user.id,
                action="EMAIL_VERIFICATION_SENT",
                entity_type="user",
                entity_id=user.id,
                description="Email verification link re-sent",
                request=request,
            )

    return DataResponse(
        data=MessageData(
            message="If an unverified account exists for this email address, a verification email has been sent."
        )
    )


@router.get("/institutions", response_model=DataResponse[list[PublicInstitutionOut]])
def get_public_institutions(
    db: Session = Depends(get_db),
):
    """
    List active universities for login selector when using enrollment/roll number authentication.
    """
    institutions = (
        db.query(Institution)
        .filter(
            Institution.deleted_at.is_(None),
            Institution.is_active.is_(True),
        )
        .order_by(Institution.name.asc())
        .all()
    )
    return DataResponse(
        data=[
            PublicInstitutionOut(id=inst.id, name=inst.name, code=inst.code)
            for inst in institutions
        ]
    )


@router.post("/forgot-password", response_model=DataResponse[dict])
async def forgot_password(
    body: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(5, 60, "forgot_password")),
):
    """
    Request password reset or password setup for eligible accounts.
    Generates a secure, time-limited, single-use reset token stored via JTI.
    The reset token is NEVER returned in the API response; it must be delivered
    out-of-band (e.g. email). This prevents account enumeration and token leakage.
    """
    normalized_email = body.email.strip().lower()
    user = db.query(User).filter(
        func.lower(User.email) == normalized_email,
        User.deleted_at.is_(None),
    ).first()

    if user and delivery_available():
        jti = secrets.token_urlsafe(32)  # 256-bit random JTI
        now = datetime.now(dt_timezone.utc)
        payload = {
            "user_id": user.id,
            "email": user.email,
            "purpose": "password_reset",
            "jti": jti,
            "exp": now + timedelta(minutes=30),
            "iat": now,
        }
        reset_token = jwt.encode(payload, settings.JWT_SECRET, algorithm="HS256")
        try:
            send_reset_link(user.email, reset_token)
        except Exception:
            # Keep the public response generic. A failed delivery must not invalidate
            # a previously delivered link or create a usable, undelivered token.
            import logging
            logging.getLogger(__name__).exception("Password recovery delivery failed")
        else:
            user.password_reset_jti = jti
            db.commit()
        record_audit_log(
            db=db,
            user_id=user.id,
            action="PASSWORD_RESET_REQUESTED",
            entity_type="user",
            entity_id=user.id,
            description="Password reset/setup token generated and stored (not exposed in response)",
            request=request,
        )

    # Always return the same generic message to prevent account enumeration
    return DataResponse(
        data={
            "message": "If an eligible account exists, password setup instructions have been sent to that address.",
        }
    )


@router.post("/reset-password", response_model=DataResponse[MessageData])
async def reset_password(
    body: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(5, 60, "reset_password")),
):
    """
    Set or reset password using a verified, time-limited, single-use token.
    Validates the JTI claim against the stored value in the database,
    rejecting replayed or previously consumed tokens.
    """
    try:
        payload = jwt.decode(body.token, settings.JWT_SECRET, algorithms=["HS256"])
        if payload.get("purpose") != "password_reset":
            raise ValueError("Invalid token purpose")
        user_id = payload.get("user_id")
        token_jti = payload.get("jti")
        if not user_id:
            raise ValueError("Missing user id in token")
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "invalid_token", "message": "Invalid or expired password reset token"},
        )

    validate_password_strength(body.new_password)

    user = db.query(User).filter(User.id == int(user_id), User.deleted_at.is_(None)).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "invalid_token", "message": "Invalid or expired password reset token"},
        )

    # Single-use enforcement: JTI in token must match stored JTI (cleared after use)
    stored_jti = getattr(user, "password_reset_jti", None)
    if not token_jti or not stored_jti or token_jti != stored_jti:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "invalid_token", "message": "This password reset link has already been used or is invalid"},
        )

    # Consume with one conditional update so concurrent requests cannot both win.
    changed = db.execute(
        update(User).where(
            User.id == user.id,
            User.password_reset_jti == token_jti,
            User.deleted_at.is_(None),
        ).values(
            password_reset_jti=None,
            password_hash=hash_password(body.new_password),
            session_version=User.session_version + 1,
        )
    )
    if changed.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "invalid_token", "message": "Invalid or expired password reset token"},
        )
    db.commit()

    record_audit_log(
        db=db,
        user_id=user.id,
        action="PASSWORD_RESET_COMPLETED",
        entity_type="user",
        entity_id=user.id,
        description="User password successfully set/reset via single-use token",
        request=request,
    )

    return DataResponse(
        data=MessageData(message="Password has been updated successfully. You can now sign in.")
    )


@router.get("/me", response_model=DataResponse[UserProfileData])
def get_current_user_profile(
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Fetch authenticated user profile details from validated JWT and database.
    """
    user = db.query(User).filter(User.id == current_user.user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "user_not_found", "message": "User not found"},
        )

    display_name = user.display_name or user.name or current_user.display_name
    avatar_url = user.avatar_url or current_user.avatar_url

    # Look up institution membership for role-based portal routing
    membership = (
        db.query(InstitutionMembership)
        .filter(
            InstitutionMembership.user_id == user.id,
            InstitutionMembership.deleted_at.is_(None),
            InstitutionMembership.status == "active",
        )
        .first()
    )
    inst = db.get(Institution, membership.institution_id) if membership else None

    pref = getattr(user, "preferences", None)
    return DataResponse(
        data=UserProfileData(
            user_id=user.id,
            email=user.email,
            email_verified=bool(getattr(user, "email_verified", True)),
            timezone=user.timezone,
            weekly_work_hour_limit=float((user.weekly_work_hour_limit if user.weekly_work_hour_limit is not None else 20.0)),
            display_name=display_name,
            avatar_url=avatar_url,
            currency=user.currency or "INR",
            language=user.language or "en",
            theme=user.theme or "dark",
            minimum_transition_minutes=int((user.minimum_transition_minutes if getattr(user, "minimum_transition_minutes", None) is not None else 15)),
            week_starts_on=pref.week_starts_on if pref else "monday",
            time_format=pref.time_format if pref else "12h",
            default_calendar_view=(pref.default_calendar_view if (pref and pref.default_calendar_view in ("7day", "5day")) else "7day"),
            reduced_motion=pref.reduced_motion if pref else "system",
            planning_hours_start=int(pref.planning_hours_start if pref else 9),
            planning_hours_end=int(pref.planning_hours_end if pref else 18),
            preferred_session_duration=int(pref.preferred_session_duration if pref else 45),
            preferred_break_duration=int(pref.preferred_break_duration if pref else 15),
            oauth_provider=user.oauth_provider,
            has_password=bool(user.password_hash),
            created_at=user.created_at,
            institution_id=membership.institution_id if membership else None,
            institution_name=inst.name if inst else None,
            institution_role=membership.role if membership else None,
            email_registration_policy=inst.email_registration_policy if inst else None,
        )
    )


@router.patch("/me", response_model=DataResponse[UserProfileData])
def update_current_user_profile(
    body: UserProfileUpdate,
    request: Request,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Update authenticated student profile details.
    Validates IANA timezone, weekly_work_hour_limit (0-168), and minimum_transition_minutes.
    """
    user = db.query(User).filter(User.id == current_user.user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "user_not_found", "message": "User not found"},
        )

    if body.timezone is not None:
        validate_iana_timezone(body.timezone)
        user.timezone = body.timezone

    if body.display_name is not None:
        user.display_name = body.display_name.strip()
        user.name = body.display_name.strip()

    if body.avatar_url is not None:
        user.avatar_url = body.avatar_url.strip() if body.avatar_url else None

    if body.weekly_work_hour_limit is not None:
        if body.weekly_work_hour_limit < 0.0 or body.weekly_work_hour_limit > 168.0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "validation_error",
                    "message": "weekly_work_hour_limit must be between 0 and 168",
                },
            )
        user.weekly_work_hour_limit = body.weekly_work_hour_limit

    if body.currency is not None:
        user.currency = body.currency.strip()

    if body.language is not None:
        user.language = body.language.strip()

    if body.theme is not None:
        user.theme = body.theme.strip()

    if body.minimum_transition_minutes is not None:
        user.minimum_transition_minutes = body.minimum_transition_minutes

    pref = user.preferences
    if (
        body.week_starts_on is not None
        or body.time_format is not None
        or body.default_calendar_view is not None
        or body.reduced_motion is not None
        or body.planning_hours_start is not None
        or body.planning_hours_end is not None
        or body.preferred_session_duration is not None
        or body.preferred_break_duration is not None
    ):
        if not pref:
            pref = UserPreference(user_id=user.id)
            db.add(pref)
            db.flush()

        if body.week_starts_on is not None:
            pref.week_starts_on = body.week_starts_on
        if body.time_format is not None:
            pref.time_format = body.time_format
        if body.default_calendar_view is not None:
            raw_view = body.default_calendar_view.strip().lower()
            if raw_view in ("7day", "week", "day", "month"):
                pref.default_calendar_view = "7day"
            elif raw_view in ("5day", "workweek"):
                pref.default_calendar_view = "5day"
            else:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={"code": "validation_error", "message": "default_calendar_view must be '7day' or '5day'"},
                )
        if body.reduced_motion is not None:
            pref.reduced_motion = body.reduced_motion
        if body.planning_hours_start is not None:
            pref.planning_hours_start = body.planning_hours_start
        if body.planning_hours_end is not None:
            pref.planning_hours_end = body.planning_hours_end
        if body.preferred_session_duration is not None:
            pref.preferred_session_duration = body.preferred_session_duration
        if body.preferred_break_duration is not None:
            pref.preferred_break_duration = body.preferred_break_duration

        if pref.planning_hours_start > pref.planning_hours_end:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "validation_error", "message": "Planning start hour cannot be after end hour"},
            )

    db.commit()
    db.refresh(user)

    record_audit_log(
        db=db,
        user_id=user.id,
        action="SETTINGS_CHANGED",
        entity_type="user",
        entity_id=user.id,
        description="User updated profile and preferences",
        request=request,
    )

    # Look up institution membership for role-based portal routing
    membership = (
        db.query(InstitutionMembership)
        .filter(
            InstitutionMembership.user_id == user.id,
            InstitutionMembership.deleted_at.is_(None),
            InstitutionMembership.status == "active",
        )
        .first()
    )
    inst = db.get(Institution, membership.institution_id) if membership else None

    pref = user.preferences
    return DataResponse(
        data=UserProfileData(
            user_id=user.id,
            email=user.email,
            email_verified=bool(getattr(user, "email_verified", True)),
            timezone=user.timezone,
            weekly_work_hour_limit=float((user.weekly_work_hour_limit if user.weekly_work_hour_limit is not None else 20.0)),
            display_name=user.display_name or user.name,
            avatar_url=user.avatar_url,
            currency=user.currency or "INR",
            language=user.language or "en",
            theme=user.theme or "dark",
            minimum_transition_minutes=int((user.minimum_transition_minutes if getattr(user, "minimum_transition_minutes", None) is not None else 15)),
            week_starts_on=pref.week_starts_on if pref else "monday",
            time_format=pref.time_format if pref else "12h",
            default_calendar_view=pref.default_calendar_view if pref else "week",
            reduced_motion=pref.reduced_motion if pref else "system",
            planning_hours_start=int(pref.planning_hours_start if pref else 9),
            planning_hours_end=int(pref.planning_hours_end if pref else 18),
            preferred_session_duration=int(pref.preferred_session_duration if pref else 45),
            preferred_break_duration=int(pref.preferred_break_duration if pref else 15),
            oauth_provider=user.oauth_provider,
            has_password=bool(user.password_hash),
            created_at=user.created_at,
            institution_id=membership.institution_id if membership else None,
            institution_name=inst.name if inst else None,
            institution_role=membership.role if membership else None,
            email_registration_policy=inst.email_registration_policy if inst else None,
        )
    )


@router.post("/change-password", response_model=DataResponse[MessageData])
def change_password(
    body: ChangePasswordRequest,
    request: Request,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    _rate_limit: None = Depends(rate_limit(5, 60, "change_password")),
):
    """
    Change password for authenticated student.
    Only available for email/password users (not OAuth-only users).
    Verifies current password, validates new password complexity (8+ chars, 1 uppercase, 1 digit),
    hashes new password with bcrypt, and updates in database.
    """
    user = db.query(User).filter(User.id == current_user.user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "user_not_found", "message": "User not found"},
        )

    if not user.password_hash:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "oauth_user",
                "message": "Password management is not available for OAuth accounts.",
            },
        )

    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "invalid_credentials",
                "message": "Incorrect current password",
            },
        )

    validate_password_strength(body.new_password)

    user.password_hash = hash_password(body.new_password)
    user.session_version += 1
    db.commit()

    record_audit_log(
        db=db,
        user_id=user.id,
        action="PASSWORD_CHANGED",
        entity_type="user",
        entity_id=user.id,
        description="Student changed their account password",
        request=request,
    )

    return DataResponse(data=MessageData(message="Password changed successfully"))



@router.post("/delete-account", response_model=DataResponse[MessageData])
def delete_account(
    body: DeleteAccountRequest,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    _rate_limit: None = Depends(rate_limit(5, 60, "delete_account")),
):
    """
    Soft delete authenticated student account.
    Requires password verification for email users, or confirm: 'DELETE' for OAuth users.
    Sets user.deleted_at = now() and cascades soft-delete to time blocks and prefs.
    """
    user = db.query(User).filter(User.id == current_user.user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "user_not_found", "message": "User not found"},
        )

    if user.password_hash:
        # Email/password user: accept either valid password or confirm == "DELETE"
        has_valid_pwd = body.password and verify_password(body.password, user.password_hash)
        has_valid_confirm = body.confirm and body.confirm.strip() == "DELETE"
        if not has_valid_pwd and not has_valid_confirm:
            if body.password:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail={
                        "code": "invalid_credentials",
                        "message": "Incorrect password",
                    },
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "confirmation_required",
                    "message": "Please enter your password or type DELETE to confirm.",
                },
            )
    else:
        # OAuth user: require confirm == "DELETE"
        if not body.confirm or body.confirm.strip() != "DELETE":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "confirmation_required",
                    "message": "Please type DELETE to confirm account deletion.",
                },
            )

    # Soft delete user
    now = datetime.now(dt_timezone.utc)
    user.deleted_at = now

    # Cascade soft delete: mark time blocks as deleted
    db.query(TimeBlock).filter(TimeBlock.user_id == user.id).update({TimeBlock.deleted: True})

    # Disable notification prefs
    prefs = db.query(NotificationPrefs).filter(NotificationPrefs.user_id == user.id).first()
    if prefs:
        prefs.push_enabled = False
        prefs.email_enabled = False

    db.commit()

    return DataResponse(data=MessageData(message="Account deleted"))


@router.get("/export", response_model=DataResponse[ExportDataResponse])
def export_user_data(
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Export all schedule data for the authenticated student: profile, courses, time blocks, study tasks, and notification preferences.
    """
    user = db.query(User).filter(User.id == current_user.user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "user_not_found", "message": "User not found"},
        )

    courses = db.query(Course).filter(Course.user_id == user.id).all()
    blocks = db.query(TimeBlock).filter(TimeBlock.user_id == user.id, TimeBlock.deleted == False).all()
    tasks = db.query(StudyTask).filter(StudyTask.user_id == user.id).all()
    prefs = db.query(NotificationPrefs).filter(NotificationPrefs.user_id == user.id).first()

    courses_data = [
        {"id": c.id, "code": c.code, "name": c.name, "color": c.color, "term": c.term}
        for c in courses
    ]
    blocks_data = [
        {
            "id": b.id,
            "type": str(b.type.value if hasattr(b.type, "value") else b.type),
            "title": b.title,
            "location": b.location,
            "day_of_week": b.day_of_week,
            "start_time": str(b.start_time),
            "end_time": str(b.end_time),
            "duration_minutes": b.duration_minutes,
            "course_id": b.course_id,
            "hourly_wage": float(b.hourly_wage) if b.hourly_wage is not None else None,
            "is_flexible": b.is_flexible,
            "is_recurring": b.is_recurring,
            "specific_date": str(b.specific_date) if b.specific_date else None,
        }
        for b in blocks
    ]
    tasks_data = [
        {
            "id": t.id,
            "title": t.title,
            "course_id": t.course_id,
            "total_hours_required": float(t.total_hours_required),
            "deadline": str(t.deadline),
            "status": str(t.status.value if hasattr(t.status, "value") else t.status),
        }
        for t in tasks
    ]
    prefs_data = None
    if prefs:
        prefs_data = {
            "push_enabled": prefs.push_enabled,
            "email_enabled": prefs.email_enabled,
            "class_reminder_min": prefs.class_reminder_min,
            "shift_reminder_min": prefs.shift_reminder_min,
            "study_reminder_min": prefs.study_reminder_min,
            "deadline_reminder": prefs.deadline_reminder,
            "conflict_alerts": prefs.conflict_alerts,
        }

    user_data = {
        "id": user.id,
        "email": user.email,
        "display_name": user.display_name or user.name,
        "timezone": user.timezone,
        "weekly_work_hour_limit": float((user.weekly_work_hour_limit if user.weekly_work_hour_limit is not None else 20.0)),
        "currency": user.currency or "INR",
        "language": user.language or "en",
        "theme": user.theme or "dark",
        "oauth_provider": user.oauth_provider,
        "created_at": str(user.created_at),
    }

    return DataResponse(
        data=ExportDataResponse(
            user=user_data,
            courses=courses_data,
            time_blocks=blocks_data,
            study_tasks=tasks_data,
            notification_prefs=prefs_data,
            exported_at=datetime.now(dt_timezone.utc).isoformat(),
        )
    )


def _issue_institution_selection_response(
    db: Session,
    *,
    email: str,
    candidates: list[dict],
    auth_method: str,
    google_id: Optional[str] = None,
    display_name: Optional[str] = None,
    avatar_url: Optional[str] = None,
    hosted_domain: Optional[str] = None,
) -> DataResponse[AuthResponseData]:
    """Create a single-use short-lived selection challenge and return institution choices without issuing an access JWT."""
    jti = secrets.token_urlsafe(24)
    token_hash = hash_purpose_token("institution_select", jti)
    now = datetime.now(dt_timezone.utc)
    expires_at = now + timedelta(minutes=5)
    challenge = PasswordlessAuthChallenge(
        email=email,
        institution_id=None,
        purpose="institution_select",
        token_hash=token_hash,
        expires_at=expires_at,
        sent_at=now,
    )
    db.add(challenge)
    db.commit()

    payload = {
        "purpose": "institution_select",
        "jti": jti,
        "email": email,
        "auth_method": auth_method,
        "google_id": google_id,
        "display_name": display_name,
        "avatar_url": avatar_url,
        "hosted_domain": hosted_domain,
        "exp": expires_at,
        "iat": now,
    }
    selection_token = jwt.encode(payload, settings.JWT_SECRET, algorithm="HS256")
    institutions_out = [
        PublicInstitutionOut(
            id=c["institution"].id,
            name=c["institution"].name,
            code=c["institution"].code,
        )
        for c in candidates
    ]
    return DataResponse(
        data=AuthResponseData(
            user_id=None,
            email=email,
            token=None,
            requires_institution_selection=True,
            selection_token=selection_token,
            institutions=institutions_out,
            message="Multiple institutions match your email. Select your institution to continue.",
        )
    )


@router.post("/oauth/google", response_model=DataResponse[AuthResponseData])
async def oauth_google(
    body: OAuthGoogleRequest,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(10, 60, "oauth")),
):
    """
    Authenticate or onboard user using a verified Google ID/access token.
    - Resolves existing linked users by stable Google subject (`sub`).
    - Never auto-links a new Google identity to an existing email/password account.
    - Enforces institution-approved student records and email registration policy.
    """
    if body.captcha_token or settings.CAPTCHA_ENFORCE:
        await verify_captcha_token(body.captcha_token, request.client.host if request.client else None)

    profile = await verify_google_id_token(body.id_token)
    google_id = profile["google_id"]
    google_email = normalize_email(profile["email"])
    display_name = profile.get("display_name")
    avatar_url = profile.get("avatar_url")
    hosted_domain = profile.get("hosted_domain")

    # 1. Resolve existing user by stable Google subject (`sub`)
    user = db.query(User).filter(User.google_id == google_id).first()
    if user:
        if user.deleted_at is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "user_deleted", "message": "This account has been deleted"},
            )
        lookup_email = normalize_email(user.email)
    else:
        # 2. Never auto-attach a new Google identity solely because emails match
        existing = db.query(User).filter(func.lower(User.email) == google_email).first()
        if existing:
            if existing.deleted_at is not None:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail={"code": "user_deleted", "message": "This account has been deleted"},
                )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "email_exists",
                    "message": "This email is already registered with email/password. Please sign in that way or confirm account linking.",
                },
            )
        lookup_email = google_email

    # 3. Resolve institution context
    if body.institution_id is not None or (body.institution_code and body.institution_code.strip()):
        institution = get_active_institution_by_id_or_code(
            db,
            institution_id=body.institution_id,
            institution_code=body.institution_code,
        )
        if not institution:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "institution_not_found", "message": "Selected institution was not found or is inactive."},
            )
        user, membership = provision_institutional_user_access(
            db,
            institution=institution,
            verified_email=lookup_email,
            existing_user=user,
            google_id=google_id,
            display_name=display_name,
            avatar_url=avatar_url,
            google_hosted_domain=hosted_domain,
            oauth_provider="google",
            request=request,
        )
        token = create_access_token(user_id=user.id, email=user.email, session_version=user.session_version)
        record_audit_log(
            db=db,
            user_id=user.id,
            action="LOGIN_SUCCESS",
            entity_type="user",
            entity_id=user.id,
            description="Authenticated via Google OAuth for institution",
            metadata={"institution_id": membership.institution_id},
            request=request,
        )
        return DataResponse(
            data=AuthResponseData(
                user_id=user.id,
                email=user.email,
                token=token,
                timezone=user.timezone,
                display_name=user.display_name or user.name,
                avatar_url=user.avatar_url,
                institution_id=membership.institution_id,
                institution_role=membership.role,
            )
        )

    # No explicit institution selected: find eligible active memberships or approved records
    candidates = find_eligible_institutions(
        db,
        lookup_email,
        existing_user=user,
        google_hosted_domain=hosted_domain,
    )

    if len(candidates) > 1:
        return _issue_institution_selection_response(
            db,
            email=lookup_email,
            candidates=candidates,
            auth_method="google",
            google_id=google_id,
            display_name=display_name,
            avatar_url=avatar_url,
            hosted_domain=hosted_domain,
        )

    if len(candidates) == 1:
        user, membership = provision_institutional_user_access(
            db,
            institution=candidates[0]["institution"],
            verified_email=lookup_email,
            existing_user=user,
            google_id=google_id,
            display_name=display_name,
            avatar_url=avatar_url,
            google_hosted_domain=hosted_domain,
            oauth_provider="google",
            request=request,
        )
        token = create_access_token(user_id=user.id, email=user.email, session_version=user.session_version)
        record_audit_log(
            db=db,
            user_id=user.id,
            action="LOGIN_SUCCESS",
            entity_type="user",
            entity_id=user.id,
            description="Authenticated via Google OAuth",
            metadata={"institution_id": membership.institution_id},
            request=request,
        )
        return DataResponse(
            data=AuthResponseData(
                user_id=user.id,
                email=user.email,
                token=token,
                timezone=user.timezone,
                display_name=user.display_name or user.name,
                avatar_url=user.avatar_url,
                institution_id=membership.institution_id,
                institution_role=membership.role,
            )
        )

    # 0 institutional matches
    if user is not None:
        total_memberships = db.query(InstitutionMembership).filter(InstitutionMembership.user_id == user.id).count()
        if total_memberships > 0:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "membership_inactive",
                    "message": "Your institutional membership is inactive or revoked. Please contact an administrator.",
                },
            )

    if body.require_institution:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "institution_approval_required",
                "message": "Your institution must approve your email before you can access the student portal.",
            },
        )

    # Standalone personal workspace fallback (no institutional access granted)
    if user is None:
        user = User(
            name=display_name or lookup_email.split("@")[0],
            display_name=display_name or lookup_email.split("@")[0],
            email=lookup_email,
            google_id=google_id,
            oauth_provider="google",
            email_verified=True,
            email_verified_at=datetime.now(dt_timezone.utc),
            avatar_url=avatar_url,
            password_hash=None,
            timezone="Europe/London",
            weekly_work_hour_limit=20.0,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    else:
        if avatar_url and not user.avatar_url:
            user.avatar_url = avatar_url
        if display_name and not user.display_name:
            user.display_name = display_name
        if not getattr(user, "email_verified", False):
            user.email_verified = True
            user.email_verified_at = datetime.now(dt_timezone.utc)
        db.commit()
        db.refresh(user)

    token = create_access_token(user_id=user.id, email=user.email, session_version=user.session_version)
    return DataResponse(
        data=AuthResponseData(
            user_id=user.id,
            email=user.email,
            token=token,
            timezone=user.timezone,
            display_name=user.display_name or user.name,
            avatar_url=user.avatar_url,
            institution_id=None,
            institution_role=None,
        )
    )


@router.post("/oauth/google/link", response_model=DataResponse[MessageData])
async def link_google_authenticated(
    body: GoogleLinkRequestIn,
    request: Request,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(5, 60, "oauth_link")),
):
    """Explicitly link a Google identity (`sub`) to the currently authenticated SyncShift account."""
    user = db.query(User).filter(User.id == current_user.user_id, User.deleted_at.is_(None)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail={"code": "user_not_found", "message": "User not found"})

    profile = await verify_google_id_token(body.id_token)
    google_id = profile["google_id"]
    google_email = normalize_email(profile["email"])

    if google_email != normalize_email(user.email):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "email_mismatch",
                "message": "The Google account email must match your registered SyncShift email to link.",
            },
        )

    other_user = db.query(User).filter(User.google_id == google_id, User.id != user.id).first()
    if other_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "google_already_linked", "message": "This Google account is already linked to another SyncShift user."},
        )

    if user.google_id and user.google_id != google_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "already_linked", "message": "A different Google identity is already linked to your account."},
        )

    user.google_id = google_id
    if not user.oauth_provider:
        user.oauth_provider = "google"
    if profile.get("avatar_url") and not user.avatar_url:
        user.avatar_url = profile["avatar_url"]
    db.commit()

    record_audit_log(
        db=db,
        user_id=user.id,
        action="GOOGLE_ACCOUNT_LINKED",
        entity_type="user",
        entity_id=user.id,
        description="User explicitly linked Google provider identity",
        request=request,
    )
    return DataResponse(data=MessageData(message="Google account linked successfully."))


@router.post("/oauth/google/link-confirm", response_model=DataResponse[AuthResponseData])
async def link_google_with_password(
    body: GoogleLinkConfirmIn,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(5, 60, "oauth_link")),
):
    """Link a Google identity to an existing password account only after verifying both credentials."""
    profile = await verify_google_id_token(body.id_token)
    google_id = profile["google_id"]
    google_email = normalize_email(profile["email"])

    if not body.password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "password_required", "message": "Current account password is required to link Google."},
        )

    user = db.query(User).filter(func.lower(User.email) == google_email, User.deleted_at.is_(None)).first()
    if not user or not user.password_hash or not verify_password(body.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "unauthorized", "message": "Invalid credentials for account linking."},
        )

    other_user = db.query(User).filter(User.google_id == google_id, User.id != user.id).first()
    if other_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "google_already_linked", "message": "This Google account is already linked to another account."},
        )

    if user.google_id and user.google_id != google_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "already_linked", "message": "A different Google identity is already linked to this account."},
        )

    user.google_id = google_id
    if not user.oauth_provider:
        user.oauth_provider = "google"
    user.email_verified = True
    user.email_verified_at = user.email_verified_at or datetime.now(dt_timezone.utc)
    db.commit()
    db.refresh(user)

    membership = (
        db.query(InstitutionMembership)
        .filter(
            InstitutionMembership.user_id == user.id,
            InstitutionMembership.deleted_at.is_(None),
            InstitutionMembership.status == "active",
        )
        .first()
    )
    token = create_access_token(user_id=user.id, email=user.email, session_version=user.session_version)
    record_audit_log(
        db=db,
        user_id=user.id,
        action="GOOGLE_ACCOUNT_LINKED",
        entity_type="user",
        entity_id=user.id,
        description="Linked Google provider identity via credential verification",
        request=request,
    )
    return DataResponse(
        data=AuthResponseData(
            user_id=user.id,
            email=user.email,
            token=token,
            timezone=user.timezone,
            display_name=user.display_name or user.name,
            avatar_url=user.avatar_url,
            institution_id=membership.institution_id if membership else None,
            institution_role=membership.role if membership else None,
        )
    )


@router.post("/oauth/microsoft", response_model=DataResponse[AuthResponseData])
async def oauth_microsoft(
    body: OAuthMicrosoftRequest,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(10, 60, "oauth")),
):
    """
    Authenticate or register user using Microsoft OpenID Connect ID token.
    Extracts oid/sub (microsoft_id), email, and display name.
    """
    if body.captcha_token:
        await verify_captcha_token(body.captcha_token, request.client.host if request.client else None)

    profile = await verify_microsoft_token(body.id_token, expected_nonce=body.nonce)
    microsoft_id = profile["microsoft_id"]
    email = profile["email"]
    display_name = profile.get("display_name")
    avatar_url = profile.get("avatar_url")

    # 1. Check if user with microsoft_id exists
    user = db.query(User).filter(User.microsoft_id == microsoft_id).first()
    if user:
        if user.deleted_at is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "user_deleted", "message": "This account has been deleted"},
            )
        if display_name and not user.display_name:
            user.display_name = display_name
        if not getattr(user, "email_verified", False):
            user.email_verified = True
            user.email_verified_at = datetime.now(dt_timezone.utc)
        db.commit()
        db.refresh(user)
    else:
        # 2. Check if email already registered with email/password or different provider
        existing = db.query(User).filter(User.email == email).first()
        if existing:
            if existing.deleted_at is not None:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail={"code": "user_deleted", "message": "This account has been deleted"},
                )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "email_exists",
                    "message": "This email is already registered with email/password. Please sign in that way.",
                },
            )

        # 3. Create new OAuth user
        user = User(
            name=display_name or email.split("@")[0],
            display_name=display_name or email.split("@")[0],
            email=email,
            microsoft_id=microsoft_id,
            oauth_provider="microsoft",
            email_verified=True,
            email_verified_at=datetime.now(dt_timezone.utc),
            avatar_url=avatar_url,
            password_hash=None,
            timezone="Europe/London",
            weekly_work_hour_limit=20.0,
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    membership = (
        db.query(InstitutionMembership)
        .filter(
            InstitutionMembership.user_id == user.id,
            InstitutionMembership.deleted_at.is_(None),
            InstitutionMembership.status == "active",
        )
        .first()
    )

    token = create_access_token(user_id=user.id, email=user.email, session_version=user.session_version)
    return DataResponse(
        data=AuthResponseData(
            user_id=user.id,
            email=user.email,
            token=token,
            timezone=user.timezone,
            display_name=user.display_name or user.name,
            avatar_url=user.avatar_url,
            institution_id=membership.institution_id if membership else None,
            institution_role=membership.role if membership else None,
        )
    )


# ---------------------------------------------------------------------------
# Passwordless Email Verification Fallback (Magic Link + HMAC OTP)
# ---------------------------------------------------------------------------

def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt.replace(tzinfo=dt_timezone.utc) if dt.tzinfo is None else dt


@router.post("/passwordless/request", response_model=DataResponse[dict])
async def request_passwordless_login(
    body: PasswordlessRequestIn,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(5, 60, "passwordless_request")),
):
    """
    Request a one-time magic link and 6-digit OTP for passwordless sign-in.
    Enforces uniform resend cooldowns and generic responses to prevent roster/account enumeration.
    """
    if body.captcha_token or settings.CAPTCHA_ENFORCE:
        await verify_captcha_token(body.captcha_token, request.client.host if request.client else None)

    if not verification_delivery_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "service_not_configured",
                "message": "Email sign-in delivery is not configured on this server.",
            },
        )

    norm_email = normalize_email(str(body.email))
    remaining_cooldown = check_resend_cooldown(norm_email, RESEND_COOLDOWN_SECONDS)
    if remaining_cooldown is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "code": "resend_cooldown",
                "message": f"Please wait {remaining_cooldown} seconds before requesting another verification email.",
            },
            headers={"Retry-After": str(remaining_cooldown)},
        )

    # Record cooldown uniformly regardless of whether email is approved to avoid enumeration
    record_resend_cooldown(norm_email)

    existing_user = db.query(User).filter(func.lower(User.email) == norm_email).first()
    if existing_user and existing_user.deleted_at is not None:
        # Deleted users must never receive login links or leak status
        return DataResponse(
            data={
                "message": "If this email is approved for sign-in, a verification link and one-time code have been sent.",
                "cooldown_seconds": RESEND_COOLDOWN_SECONDS,
            }
        )

    eligible = False
    if body.institution_id is not None:
        inst = get_active_institution_by_id_or_code(db, institution_id=body.institution_id)
        if inst:
            candidates = find_eligible_institutions(db, norm_email, existing_user=existing_user)
            eligible = any(c["institution"].id == inst.id for c in candidates)
    else:
        candidates = find_eligible_institutions(db, norm_email, existing_user=existing_user)
        eligible = len(candidates) > 0

    if eligible:
        now = datetime.now(dt_timezone.utc)
        raw_token, token_hash, raw_otp, otp_hash, otp_salt, expires_at = generate_short_token_and_otp(
            PASSWORDLESS_PURPOSE,
            expires_minutes=10,
        )
        try:
            send_passwordless_login_email(norm_email, raw_token, raw_otp, expires_minutes=10)
        except Exception:
            logging.getLogger(__name__).exception("Passwordless login email delivery failed")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail={
                    "code": "email_delivery_failed",
                    "message": "Unable to send verification email right now. Please try again later.",
                },
            )

        # Invalidate any prior active challenges for this email
        db.execute(
            update(PasswordlessAuthChallenge)
            .where(
                PasswordlessAuthChallenge.email == norm_email,
                PasswordlessAuthChallenge.purpose == "login",
                PasswordlessAuthChallenge.consumed_at.is_(None),
                PasswordlessAuthChallenge.invalidated_at.is_(None),
            )
            .values(invalidated_at=now)
        )
        challenge = PasswordlessAuthChallenge(
            email=norm_email,
            institution_id=body.institution_id,
            purpose="login",
            token_hash=token_hash,
            otp_hash=otp_hash,
            otp_salt=otp_salt,
            attempts=0,
            max_attempts=5,
            expires_at=expires_at,
            sent_at=now,
        )
        db.add(challenge)
        db.commit()

        record_audit_log(
            db=db,
            user_id=existing_user.id if existing_user else 0,
            action="PASSWORDLESS_LOGIN_REQUESTED",
            entity_type="passwordless_auth_challenge",
            entity_id=challenge.id,
            description=f"Passwordless login challenge issued for institution_id={body.institution_id}",
            request=request,
        ) if existing_user else None

    return DataResponse(
        data={
            "message": "If this email is approved for sign-in, a verification link and one-time code have been sent.",
            "cooldown_seconds": RESEND_COOLDOWN_SECONDS,
        }
    )


@router.post("/passwordless/verify", response_model=DataResponse[AuthResponseData])
async def verify_passwordless_login(
    body: PasswordlessVerifyIn,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(10, 60, "passwordless_verify")),
):
    """
    Verify either a single-use magic-link token or a 6-digit OTP, check institution approval/policy,
    and issue a JWT only after both authentication and institutional authorization succeed.
    """
    now = datetime.now(dt_timezone.utc)
    challenge: Optional[PasswordlessAuthChallenge] = None

    if body.token:
        clean_token = body.token.strip()
        token_hash = hash_purpose_token(PASSWORDLESS_PURPOSE, clean_token)
        challenge = (
            db.query(PasswordlessAuthChallenge)
            .filter(
                PasswordlessAuthChallenge.token_hash == token_hash,
                PasswordlessAuthChallenge.purpose == "login",
            )
            .first()
        )
        if not challenge or challenge.consumed_at is not None or challenge.invalidated_at is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "invalid_token", "message": "Invalid or already used sign-in link."},
            )
        exp = _as_utc(challenge.expires_at)
        if exp is None or exp <= now:
            challenge.invalidated_at = now
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "token_expired", "message": "This sign-in link has expired. Request a new one."},
            )
        changed = db.execute(
            update(PasswordlessAuthChallenge)
            .where(
                PasswordlessAuthChallenge.id == challenge.id,
                PasswordlessAuthChallenge.consumed_at.is_(None),
                PasswordlessAuthChallenge.invalidated_at.is_(None),
            )
            .values(consumed_at=now)
        )
        if changed.rowcount != 1:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "invalid_token", "message": "Invalid or already used sign-in link."},
            )
        db.commit()
    elif body.email and body.otp:
        norm_email = normalize_email(str(body.email))
        challenge = (
            db.query(PasswordlessAuthChallenge)
            .filter(
                PasswordlessAuthChallenge.email == norm_email,
                PasswordlessAuthChallenge.purpose == "login",
                PasswordlessAuthChallenge.consumed_at.is_(None),
                PasswordlessAuthChallenge.invalidated_at.is_(None),
            )
            .order_by(PasswordlessAuthChallenge.id.desc())
            .first()
        )
        if not challenge:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "invalid_otp", "message": "Invalid or expired verification code."},
            )
        exp = _as_utc(challenge.expires_at)
        if exp is None or exp <= now:
            challenge.invalidated_at = now
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "token_expired", "message": "Verification code has expired. Request a new one."},
            )
        if challenge.attempts >= challenge.max_attempts:
            challenge.invalidated_at = now
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={"code": "too_many_attempts", "message": "Too many failed verification attempts. Request a new code."},
            )

        if not verify_otp_hash(PASSWORDLESS_PURPOSE, body.otp.strip(), challenge.otp_salt or "", challenge.otp_hash or ""):
            new_attempts = challenge.attempts + 1
            vals: dict = {"attempts": new_attempts}
            if new_attempts >= challenge.max_attempts:
                vals["invalidated_at"] = now
            db.execute(
                update(PasswordlessAuthChallenge)
                .where(PasswordlessAuthChallenge.id == challenge.id)
                .values(**vals)
            )
            db.commit()
            if new_attempts >= challenge.max_attempts:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={"code": "too_many_attempts", "message": "Too many failed verification attempts. Request a new code."},
                )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "invalid_otp", "message": "Invalid verification code."},
            )

        changed = db.execute(
            update(PasswordlessAuthChallenge)
            .where(
                PasswordlessAuthChallenge.id == challenge.id,
                PasswordlessAuthChallenge.consumed_at.is_(None),
                PasswordlessAuthChallenge.invalidated_at.is_(None),
                PasswordlessAuthChallenge.attempts < PasswordlessAuthChallenge.max_attempts,
            )
            .values(consumed_at=now)
        )
        if changed.rowcount != 1:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "invalid_otp", "message": "Verification code has already been used."},
            )
        db.commit()
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "validation_error", "message": "Provide either a magic-link token or email and 6-digit code."},
        )

    verified_email = normalize_email(challenge.email)
    existing_user = db.query(User).filter(func.lower(User.email) == verified_email).first()
    if existing_user and existing_user.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "user_deleted", "message": "This account has been deleted."},
        )

    target_institution_id = body.institution_id if body.institution_id is not None else challenge.institution_id
    if target_institution_id is not None:
        inst = get_active_institution_by_id_or_code(db, institution_id=target_institution_id)
        if not inst:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "institution_not_found", "message": "Selected institution was not found or is inactive."},
            )
        user, membership = provision_institutional_user_access(
            db,
            institution=inst,
            verified_email=verified_email,
            existing_user=existing_user,
            request=request,
        )
    else:
        candidates = find_eligible_institutions(db, verified_email, existing_user=existing_user)
        if len(candidates) > 1:
            return _issue_institution_selection_response(
                db,
                email=verified_email,
                candidates=candidates,
                auth_method="passwordless",
            )
        if len(candidates) == 0:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "institution_approval_required",
                    "message": "Your institution must approve your email before you can access the student portal.",
                },
            )
        user, membership = provision_institutional_user_access(
            db,
            institution=candidates[0]["institution"],
            verified_email=verified_email,
            existing_user=existing_user,
            request=request,
        )

    jwt_token = create_access_token(user_id=user.id, email=user.email, session_version=user.session_version)
    record_audit_log(
        db=db,
        user_id=user.id,
        action="LOGIN_SUCCESS",
        entity_type="user",
        entity_id=user.id,
        description="User authenticated via passwordless email verification",
        metadata={"institution_id": membership.institution_id},
        request=request,
    )
    return DataResponse(
        data=AuthResponseData(
            user_id=user.id,
            email=user.email,
            token=jwt_token,
            timezone=user.timezone,
            display_name=user.display_name or user.name,
            avatar_url=user.avatar_url,
            institution_id=membership.institution_id,
            institution_role=membership.role,
        )
    )


@router.post("/select-institution", response_model=DataResponse[AuthResponseData])
async def select_institution_after_auth(
    body: InstitutionSelectIn,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(10, 60, "passwordless_verify")),
):
    """Complete multi-institution selection using a single-use short-lived selection token."""
    try:
        payload = jwt.decode(body.selection_token, settings.JWT_SECRET, algorithms=["HS256"])
        if payload.get("purpose") != "institution_select":
            raise ValueError("Invalid token purpose")
        jti = payload.get("jti")
        email = normalize_email(payload.get("email"))
        if not jti or not email:
            raise ValueError("Missing claims")
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "invalid_selection_token", "message": "Institution selection session expired. Please sign in again."},
        )

    now = datetime.now(dt_timezone.utc)
    token_hash = hash_purpose_token("institution_select", jti)
    changed = db.execute(
        update(PasswordlessAuthChallenge)
        .where(
            PasswordlessAuthChallenge.token_hash == token_hash,
            PasswordlessAuthChallenge.purpose == "institution_select",
            PasswordlessAuthChallenge.consumed_at.is_(None),
            PasswordlessAuthChallenge.invalidated_at.is_(None),
        )
        .values(consumed_at=now)
    )
    if changed.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "invalid_selection_token", "message": "Institution selection link was already used or expired."},
        )
    db.commit()

    inst = get_active_institution_by_id_or_code(db, institution_id=body.institution_id)
    if not inst:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "institution_not_found", "message": "Selected institution was not found or is inactive."},
        )

    google_id = payload.get("google_id")
    existing_user = None
    if google_id:
        existing_user = db.query(User).filter(User.google_id == google_id).first()
    else:
        existing_user = db.query(User).filter(func.lower(User.email) == email).first()

    user, membership = provision_institutional_user_access(
        db,
        institution=inst,
        verified_email=normalize_email(existing_user.email) if existing_user else email,
        existing_user=existing_user,
        google_id=google_id,
        display_name=payload.get("display_name"),
        avatar_url=payload.get("avatar_url"),
        google_hosted_domain=payload.get("hosted_domain"),
        oauth_provider="google" if google_id else None,
        request=request,
    )

    jwt_token = create_access_token(user_id=user.id, email=user.email, session_version=user.session_version)
    return DataResponse(
        data=AuthResponseData(
            user_id=user.id,
            email=user.email,
            token=jwt_token,
            timezone=user.timezone,
            display_name=user.display_name or user.name,
            avatar_url=user.avatar_url,
            institution_id=membership.institution_id,
            institution_role=membership.role,
        )
    )


# ---------------------------------------------------------------------------
# Public Access Request (For Unapproved Students)
# ---------------------------------------------------------------------------

@router.post("/request-access", response_model=DataResponse[MessageData])
async def submit_institution_access_request(
    body: AccessRequestCreateIn,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(5, 60, "request_access")),
):
    """Allow an unapproved student to submit a request for administrator review without exposing roster data."""
    if body.captcha_token or settings.CAPTCHA_ENFORCE:
        await verify_captcha_token(body.captcha_token, request.client.host if request.client else None)

    inst = get_active_institution_by_id_or_code(db, institution_id=body.institution_id)
    if not inst:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "institution_not_found", "message": "Selected institution was not found."},
        )

    norm_email = normalize_email(str(body.email))
    ok, code, msg = check_institution_email_policy(inst, norm_email)
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": code, "message": msg},
        )

    existing_pending = (
        db.query(InstitutionAccessRequest)
        .filter(
            InstitutionAccessRequest.institution_id == inst.id,
            InstitutionAccessRequest.email == norm_email,
            InstitutionAccessRequest.status == "pending",
        )
        .first()
    )
    if existing_pending:
        existing_pending.full_name = body.full_name or existing_pending.full_name
        existing_pending.student_number = body.student_number or existing_pending.student_number
        existing_pending.program = body.program or existing_pending.program
        existing_pending.note = body.note or existing_pending.note
    else:
        db.add(
            InstitutionAccessRequest(
                institution_id=inst.id,
                email=norm_email,
                full_name=body.full_name,
                student_number=body.student_number,
                program=body.program,
                note=body.note,
                status="pending",
            )
        )
    db.commit()

    return DataResponse(
        data=MessageData(
            message="Your access request has been submitted to the institution administrator for review."
        )
    )


# ---------------------------------------------------------------------------
# Student Email-Change Request Workflow (Admin Approval Required)
# ---------------------------------------------------------------------------

def _serialize_email_change_request(db: Session, req: UserEmailChangeRequest) -> EmailChangeRequestOut:
    approvals = (
        db.query(EmailChangeApproval, Institution)
        .join(Institution, Institution.id == EmailChangeApproval.institution_id)
        .filter(EmailChangeApproval.request_id == req.id)
        .all()
    )
    return EmailChangeRequestOut(
        id=req.id,
        user_id=req.user_id,
        institution_id=req.institution_id,
        current_email=req.current_email,
        proposed_email=req.proposed_email,
        reason=req.reason,
        new_email_verified=bool(req.new_email_verified),
        new_email_verified_at=req.new_email_verified_at,
        status=req.status,
        decision_reason=req.decision_reason,
        decided_at=req.decided_at,
        created_at=req.created_at,
        approvals=[
            EmailChangeApprovalItemOut(
                institution_id=a.institution_id,
                institution_name=inst.name,
                status=a.status,
                decision_reason=a.decision_reason,
                decided_at=a.decided_at,
            )
            for a, inst in approvals
        ],
    )


@router.get("/email-change-requests", response_model=DataResponse[list[EmailChangeRequestOut]])
def list_my_email_change_requests(
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(UserEmailChangeRequest)
        .filter(UserEmailChangeRequest.user_id == current_user.user_id)
        .order_by(UserEmailChangeRequest.created_at.desc(), UserEmailChangeRequest.id.desc())
        .all()
    )
    return DataResponse(data=[_serialize_email_change_request(db, r) for r in rows])


@router.post("/email-change-requests", response_model=DataResponse[EmailChangeRequestOut], status_code=status.HTTP_201_CREATED)
async def create_email_change_request(
    body: EmailChangeRequestCreateIn,
    request: Request,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(5, 60, "email_change_request")),
):
    """
    Create a pending email-change request for the authenticated user.
    Verifies uniqueness, institutional policies, and sends a verification OTP + link to the proposed email.
    Never modifies User.email directly.
    """
    user = db.query(User).filter(User.id == current_user.user_id, User.deleted_at.is_(None)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail={"code": "user_not_found", "message": "User not found"})

    proposed = normalize_email(str(body.proposed_email))
    current_norm = normalize_email(user.email)
    if proposed == current_norm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "same_email", "message": "New email address must differ from your current registered email."},
        )

    existing_user = db.query(User).filter(func.lower(User.email) == proposed, User.id != user.id).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "email_exists", "message": "This email address is already associated with another account."},
        )

    existing_proposed = (
        db.query(UserEmailChangeRequest)
        .filter(
            UserEmailChangeRequest.proposed_email == proposed,
            UserEmailChangeRequest.status.in_(["pending_verification", "pending_approval"]),
        )
        .first()
    )
    if existing_proposed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "pending_request_exists", "message": "Another pending email change request already targets this address."},
        )

    existing_own_pending = (
        db.query(UserEmailChangeRequest)
        .filter(
            UserEmailChangeRequest.user_id == user.id,
            UserEmailChangeRequest.status == "pending_approval",
        )
        .first()
    )
    if existing_own_pending:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "pending_approval_exists",
                "message": "You already have a verified email change request awaiting administrator approval.",
            },
        )

    active_memberships = (
        db.query(InstitutionMembership, Institution)
        .join(Institution, Institution.id == InstitutionMembership.institution_id)
        .filter(
            InstitutionMembership.user_id == user.id,
            InstitutionMembership.deleted_at.is_(None),
            InstitutionMembership.status == "active",
            Institution.deleted_at.is_(None),
            Institution.is_active.is_(True),
        )
        .all()
    )
    if not active_memberships:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "institution_membership_required",
                "message": "An active institution membership is required for administrator-approved email changes.",
            },
        )

    for _, inst in active_memberships:
        ok, code, msg = check_institution_email_policy(inst, proposed)
        if not ok:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": code, "message": msg},
            )

    if not verification_delivery_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "service_not_configured",
                "message": "Email verification delivery is not configured on this server.",
            },
        )

    now = datetime.now(dt_timezone.utc)
    raw_token, token_hash, raw_otp, otp_hash, otp_salt, expires_at = generate_short_token_and_otp(
        EMAIL_CHANGE_PURPOSE,
        expires_minutes=15,
    )
    try:
        send_email_change_verification_email(proposed, raw_token, raw_otp, expires_minutes=15)
    except Exception:
        logging.getLogger(__name__).exception("Email change verification delivery failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "email_delivery_failed",
                "message": "Unable to send verification code to the new email address right now.",
            },
        )

    # Cancel earlier unverified drafts from this same user
    db.execute(
        update(UserEmailChangeRequest)
        .where(
            UserEmailChangeRequest.user_id == user.id,
            UserEmailChangeRequest.status == "pending_verification",
        )
        .values(status="cancelled")
    )

    primary_inst_id = active_memberships[0][1].id
    req = UserEmailChangeRequest(
        user_id=user.id,
        institution_id=primary_inst_id,
        current_email=current_norm,
        proposed_email=proposed,
        reason=body.reason,
        new_email_verified=False,
        verification_token_hash=token_hash,
        verification_otp_hash=otp_hash,
        verification_otp_salt=otp_salt,
        verification_expires_at=expires_at,
        verification_sent_at=now,
        verification_attempts=0,
        status="pending_verification",
    )
    db.add(req)
    db.flush()

    for _, inst in active_memberships:
        db.add(
            EmailChangeApproval(
                request_id=req.id,
                institution_id=inst.id,
                status="pending",
            )
        )

    db.commit()
    db.refresh(req)

    record_audit_log(
        db=db,
        user_id=user.id,
        action="EMAIL_CHANGE_REQUESTED",
        entity_type="user_email_change_request",
        entity_id=req.id,
        description=f"User requested email change from {current_norm} to {proposed}",
        metadata={"proposed_email": proposed, "institutions": [inst.id for _, inst in active_memberships]},
        request=request,
    )

    return DataResponse(data=_serialize_email_change_request(db, req))


@router.post("/email-change-requests/verify", response_model=DataResponse[EmailChangeRequestOut])
async def verify_proposed_email_change(
    body: EmailChangeVerifyIn,
    request: Request,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(10, 60, "email_change_verify")),
):
    """Verify ownership of the proposed new email address via OTP or one-time link before admin review."""
    now = datetime.now(dt_timezone.utc)
    req: Optional[UserEmailChangeRequest] = None

    if body.token:
        token_hash = hash_purpose_token(EMAIL_CHANGE_PURPOSE, body.token.strip())
        req = (
            db.query(UserEmailChangeRequest)
            .filter(
                UserEmailChangeRequest.user_id == current_user.user_id,
                UserEmailChangeRequest.verification_token_hash == token_hash,
                UserEmailChangeRequest.status == "pending_verification",
            )
            .first()
        )
        if not req:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "invalid_token", "message": "Invalid or already used verification link."},
            )
    elif body.otp:
        query = db.query(UserEmailChangeRequest).filter(
            UserEmailChangeRequest.user_id == current_user.user_id,
            UserEmailChangeRequest.status == "pending_verification",
        )
        if body.request_id is not None:
            query = query.filter(UserEmailChangeRequest.id == body.request_id)
        req = query.order_by(UserEmailChangeRequest.id.desc()).first()
        if not req:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "not_found", "message": "No pending email verification request found."},
            )
        if req.verification_attempts >= 5:
            req.status = "cancelled"
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={"code": "too_many_attempts", "message": "Too many failed attempts. Please submit a new email change request."},
            )
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "validation_error", "message": "Provide a verification code or token."},
        )

    exp = _as_utc(req.verification_expires_at)
    if exp is None or exp <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "token_expired", "message": "Verification credential expired. Please submit a new request."},
        )

    if body.otp and not body.token:
        if not verify_otp_hash(
            EMAIL_CHANGE_PURPOSE,
            body.otp.strip(),
            req.verification_otp_salt or "",
            req.verification_otp_hash or "",
        ):
            new_attempts = req.verification_attempts + 1
            vals: dict = {"verification_attempts": new_attempts}
            if new_attempts >= 5:
                vals["status"] = "cancelled"
            db.execute(
                update(UserEmailChangeRequest)
                .where(UserEmailChangeRequest.id == req.id)
                .values(**vals)
            )
            db.commit()
            if new_attempts >= 5:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={"code": "too_many_attempts", "message": "Too many failed attempts. Request cancelled."},
                )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "invalid_otp", "message": "Invalid verification code."},
            )

    changed = db.execute(
        update(UserEmailChangeRequest)
        .where(
            UserEmailChangeRequest.id == req.id,
            UserEmailChangeRequest.user_id == current_user.user_id,
            UserEmailChangeRequest.status == "pending_verification",
        )
        .values(
            new_email_verified=True,
            new_email_verified_at=now,
            status="pending_approval",
            verification_token_hash=None,
            verification_otp_hash=None,
            verification_otp_salt=None,
            verification_expires_at=None,
        )
    )
    if changed.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "invalid_state", "message": "Email change request could not be verified."},
        )
    db.commit()
    db.refresh(req)

    record_audit_log(
        db=db,
        user_id=current_user.user_id,
        action="EMAIL_CHANGE_NEW_EMAIL_VERIFIED",
        entity_type="user_email_change_request",
        entity_id=req.id,
        description=f"Verified proposed new email {req.proposed_email}; awaiting administrator approval",
        request=request,
    )
    return DataResponse(data=_serialize_email_change_request(db, req))


@router.delete("/email-change-requests/{request_id}", response_model=DataResponse[MessageData])
def cancel_my_email_change_request(
    request_id: int,
    request: Request,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    req = (
        db.query(UserEmailChangeRequest)
        .filter(
            UserEmailChangeRequest.id == request_id,
            UserEmailChangeRequest.user_id == current_user.user_id,
        )
        .first()
    )
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail={"code": "not_found", "message": "Request not found"})
    if req.status not in ("pending_verification", "pending_approval"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail={"code": "cannot_cancel", "message": "Only pending requests can be cancelled."})

    req.status = "cancelled"
    req.verification_token_hash = None
    req.verification_otp_hash = None
    req.verification_otp_salt = None
    db.commit()

    record_audit_log(
        db=db,
        user_id=current_user.user_id,
        action="EMAIL_CHANGE_CANCELLED",
        entity_type="user_email_change_request",
        entity_id=req.id,
        description="User cancelled pending email change request",
        request=request,
    )
    return DataResponse(data=MessageData(message="Email change request cancelled."))


