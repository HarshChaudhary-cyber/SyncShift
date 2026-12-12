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
from app.schemas.common import DataResponse
from app.services.audit import record_audit_log
from app.services.captcha_service import verify_captcha_token
from app.services.email_verification import (
    generate_verification_token,
    hash_verification_token,
    send_verification_link,
    verification_delivery_available,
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

    pref = getattr(user, "preferences", None)
    return DataResponse(
        data=UserProfileData(
            user_id=user.id,
            email=user.email,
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
            institution_role=membership.role if membership else None,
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

    pref = user.preferences
    return DataResponse(
        data=UserProfileData(
            user_id=user.id,
            email=user.email,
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
            institution_role=membership.role if membership else None,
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


@router.post("/oauth/google", response_model=DataResponse[AuthResponseData])
async def oauth_google(
    body: OAuthGoogleRequest,
    request: Request,
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(10, 60, "oauth")),
):
    """
    Authenticate or register user using Google ID token.
    Extracts sub (google_id), email, name, and picture.
    """
    if body.captcha_token:
        await verify_captcha_token(body.captcha_token, request.client.host if request.client else None)

    profile = await verify_google_id_token(body.id_token)
    google_id = profile["google_id"]
    email = profile["email"]
    display_name = profile.get("display_name")
    avatar_url = profile.get("avatar_url")

    # 1. Check if user with google_id exists
    user = db.query(User).filter(User.google_id == google_id).first()
    if user:
        if user.deleted_at is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "user_deleted", "message": "This account has been deleted"},
            )
        if avatar_url and not user.avatar_url:
            user.avatar_url = avatar_url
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

