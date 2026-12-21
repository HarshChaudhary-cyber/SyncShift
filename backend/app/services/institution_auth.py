"""Domain policy, approved student roster, CSV bulk import, and institutional auth helpers."""
import csv
import io
import re
import time
import threading
from datetime import datetime, timezone as dt_timezone
from typing import Optional

from fastapi import HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.institution import Institution, InstitutionMembership
from app.models.institution_auth import InstitutionApprovedEmail
from app.models.student_profile import StudentProfile
from app.models.user import User
from app.schemas.institution_auth import (
    CsvImportRowInput,
    CsvImportSummaryOut,
    CsvPreviewOut,
    CsvRowPreviewOut,
)
from app.services.audit import record_audit_log

VALID_EMAIL_POLICIES = {"approved_emails", "institutional_domain_only"}
ALLOWED_APPROVED_ROLES = {"student", "professor"}
CSV_MAX_BYTES = 2 * 1024 * 1024  # 2 MiB
CSV_MAX_ROWS = 2000
RESEND_COOLDOWN_SECONDS = 60

_EMAIL_RE = re.compile(r"^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$")
_DOMAIN_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$")

# Uniform per-email cooldown cache so unapproved and approved emails behave identically (no roster enumeration).
_cooldown_lock = threading.Lock()
_passwordless_cooldowns: dict[str, float] = {}


def normalize_email(raw: Optional[str]) -> str:
    return (raw or "").strip().lower()


def is_valid_email_format(email: str) -> bool:
    if not email or len(email) > 255 or any(c.isspace() for c in email):
        return False
    return bool(_EMAIL_RE.match(email))


def extract_email_domain(email: str) -> str:
    parts = email.split("@")
    if len(parts) != 2 or not parts[0] or not parts[1]:
        return ""
    return parts[1].lower().strip()


def normalize_institution_domain(raw_domain: Optional[str]) -> Optional[str]:
    if raw_domain is None:
        return None
    cleaned = raw_domain.strip().lower()
    if cleaned.startswith("@"):
        cleaned = cleaned[1:].strip()
    if not cleaned:
        return None
    if not _DOMAIN_RE.match(cleaned):
        return None
    return cleaned


def check_resend_cooldown(email: str, cooldown_seconds: int = RESEND_COOLDOWN_SECONDS) -> Optional[int]:
    """Return remaining cooldown seconds if active, else None."""
    now = time.monotonic()
    with _cooldown_lock:
        # Opportunistic cleanup
        expired = [k for k, ts in _passwordless_cooldowns.items() if now - ts >= cooldown_seconds]
        for k in expired:
            _passwordless_cooldowns.pop(k, None)
        last = _passwordless_cooldowns.get(email)
        if last is not None:
            remaining = int(cooldown_seconds - (now - last))
            if remaining > 0:
                return remaining
    return None


def record_resend_cooldown(email: str) -> None:
    with _cooldown_lock:
        _passwordless_cooldowns[email] = time.monotonic()


def clear_resend_cooldowns_for_tests() -> None:
    with _cooldown_lock:
        _passwordless_cooldowns.clear()


def check_institution_email_policy(
    institution: Institution,
    normalized_email: str,
    google_hosted_domain: Optional[str] = None,
) -> tuple[bool, Optional[str], Optional[str]]:
    """
    Evaluate whether normalized_email satisfies the institution's email registration policy.
    Uses exact domain matching—never substring checks—and fails closed if misconfigured.
    """
    policy = (getattr(institution, "email_registration_policy", None) or "approved_emails").strip().lower()
    if policy not in VALID_EMAIL_POLICIES:
        return (
            False,
            "invalid_email_policy",
            "Institution email registration policy is misconfigured. Contact your administrator.",
        )

    if not is_valid_email_format(normalized_email):
        return False, "invalid_email", "A valid email address is required."

    if policy == "approved_emails":
        return True, None, None

    # Option B: Official institutional email only
    official_domain = normalize_institution_domain(getattr(institution, "email_domain", None))
    if not official_domain:
        return (
            False,
            "institutional_domain_not_configured",
            "This institution requires an official institutional email address, but an administrator has not configured its official email domain yet.",
        )

    email_domain = extract_email_domain(normalized_email)
    if email_domain != official_domain:
        return (
            False,
            "institutional_domain_required",
            f"Only approved @{official_domain} institutional email addresses are accepted by {institution.name}.",
        )

    if google_hosted_domain is not None:
        clean_hd = google_hosted_domain.strip().lower()
        if clean_hd != official_domain:
            return (
                False,
                "institutional_domain_mismatch",
                f"Your Google Workspace domain does not match @{official_domain}.",
            )

    return True, None, None


def get_active_institution_by_id_or_code(
    db: Session,
    institution_id: Optional[int] = None,
    institution_code: Optional[str] = None,
) -> Optional[Institution]:
    if institution_id is not None:
        return (
            db.query(Institution)
            .filter(
                Institution.id == institution_id,
                Institution.deleted_at.is_(None),
                Institution.is_active.is_(True),
            )
            .first()
        )
    if institution_code and institution_code.strip():
        return (
            db.query(Institution)
            .filter(
                func.lower(Institution.code) == institution_code.strip().lower(),
                Institution.deleted_at.is_(None),
                Institution.is_active.is_(True),
            )
            .first()
        )
    return None


def find_eligible_institutions(
    db: Session,
    normalized_email: str,
    existing_user: Optional[User] = None,
    google_hosted_domain: Optional[str] = None,
) -> list[dict]:
    """
    Find all active institutions where the user has an active membership OR an approved email record
    that satisfies the institution's policy. Never returns institutions where membership is inactive/revoked.
    """
    candidates: dict[int, dict] = {}

    # 1. Existing active memberships (preserves admins, professors, and legacy students)
    if existing_user is not None:
        memberships = (
            db.query(InstitutionMembership, Institution)
            .join(Institution, Institution.id == InstitutionMembership.institution_id)
            .filter(
                InstitutionMembership.user_id == existing_user.id,
                InstitutionMembership.deleted_at.is_(None),
                InstitutionMembership.status == "active",
                Institution.deleted_at.is_(None),
                Institution.is_active.is_(True),
            )
            .all()
        )
        for mem, inst in memberships:
            # Check whether an approved record explicitly revoked this student
            revoked = (
                db.query(InstitutionApprovedEmail)
                .filter(
                    InstitutionApprovedEmail.institution_id == inst.id,
                    InstitutionApprovedEmail.email == normalized_email,
                    InstitutionApprovedEmail.status == "revoked",
                )
                .first()
            )
            if revoked and mem.role == "student":
                continue
            candidates[inst.id] = {
                "institution": inst,
                "membership": mem,
                "approved_record": None,
                "role": mem.role,
            }

    # 2. Approved email records (for onboarding or newly approved students)
    approved_rows = (
        db.query(InstitutionApprovedEmail, Institution)
        .join(Institution, Institution.id == InstitutionApprovedEmail.institution_id)
        .filter(
            InstitutionApprovedEmail.email == normalized_email,
            InstitutionApprovedEmail.status.in_(["approved", "active"]),
            Institution.deleted_at.is_(None),
            Institution.is_active.is_(True),
        )
        .all()
    )
    for rec, inst in approved_rows:
        if rec.approved_role not in ALLOWED_APPROVED_ROLES:
            continue
        ok, _, _ = check_institution_email_policy(inst, normalized_email, google_hosted_domain)
        if not ok:
            continue
        if existing_user is not None:
            # Do not bypass disabled/deleted memberships
            any_mem = (
                db.query(InstitutionMembership)
                .filter(
                    InstitutionMembership.user_id == existing_user.id,
                    InstitutionMembership.institution_id == inst.id,
                )
                .first()
            )
            if any_mem and (any_mem.deleted_at is not None or any_mem.status != "active"):
                continue
        if inst.id in candidates:
            candidates[inst.id]["approved_record"] = rec
        else:
            candidates[inst.id] = {
                "institution": inst,
                "membership": None,
                "approved_record": rec,
                "role": rec.approved_role,
            }

    return list(candidates.values())


def provision_institutional_user_access(
    db: Session,
    *,
    institution: Institution,
    verified_email: str,
    existing_user: Optional[User],
    google_id: Optional[str] = None,
    display_name: Optional[str] = None,
    avatar_url: Optional[str] = None,
    google_hosted_domain: Optional[str] = None,
    oauth_provider: Optional[str] = None,
    request: Optional[Request] = None,
) -> tuple[User, InstitutionMembership]:
    """
    Authorize and provision/link institutional access for an authenticated identity.
    Enforces:
    - Active institution
    - Institution email policy (including hosted domain when relevant)
    - Active membership OR valid InstitutionApprovedEmail record (never creates unapproved memberships)
    - Never reactivates deleted users or disabled memberships
    - Role strictly comes from DB membership or DB approved record
    """
    if institution.deleted_at is not None or not institution.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "institution_unavailable", "message": "This institution is currently unavailable."},
        )

    if existing_user is not None and existing_user.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "user_deleted", "message": "This account has been deleted."},
        )

    now = datetime.now(dt_timezone.utc)
    membership: Optional[InstitutionMembership] = None
    if existing_user is not None:
        membership = (
            db.query(InstitutionMembership)
            .filter(
                InstitutionMembership.user_id == existing_user.id,
                InstitutionMembership.institution_id == institution.id,
            )
            .first()
        )
        if membership and (membership.deleted_at is not None or membership.status != "active"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "membership_inactive",
                    "message": "Your institutional access has been disabled. Please contact your institution administrator.",
                },
            )

    # Check institutional email policy against the verified email (for students / onboarding)
    if not membership or membership.role == "student":
        ok, code, msg = check_institution_email_policy(
            institution,
            verified_email,
            google_hosted_domain=google_hosted_domain,
        )
        if not ok:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": code, "message": msg},
            )

    approved_record = (
        db.query(InstitutionApprovedEmail)
        .filter(
            InstitutionApprovedEmail.institution_id == institution.id,
            InstitutionApprovedEmail.email == verified_email,
        )
        .first()
    )

    if membership and membership.status == "active":
        # Even if membership exists, respect explicit revocation of student approved record
        if approved_record and approved_record.status == "revoked" and membership.role == "student":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "institution_approval_revoked",
                    "message": "Your approval for this institution has been revoked. Contact an administrator.",
                },
            )
        user = existing_user
        if avatar_url and not user.avatar_url:
            user.avatar_url = avatar_url
        if display_name and not user.display_name:
            user.display_name = display_name
        if not getattr(user, "email_verified", False):
            user.email_verified = True
            user.email_verified_at = now
        if approved_record and approved_record.status == "approved":
            approved_record.status = "active"
            approved_record.activated_user_id = user.id
            approved_record.activated_at = now
        db.commit()
        db.refresh(user)
        db.refresh(membership)
        return user, membership

    # No active membership yet -> MUST have a valid non-revoked approved record!
    if (
        not approved_record
        or approved_record.status not in ("approved", "active")
        or approved_record.approved_role not in ALLOWED_APPROVED_ROLES
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "institution_approval_required",
                "message": "Your institution must approve your email before you can access the student portal.",
            },
        )

    # Double-check email policy against the approved email record
    ok, code, msg = check_institution_email_policy(
        institution,
        verified_email,
        google_hosted_domain=google_hosted_domain,
    )
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": code, "message": msg},
        )

    if existing_user is None:
        user = User(
            name=display_name or verified_email.split("@")[0],
            display_name=display_name or verified_email.split("@")[0],
            email=verified_email,
            google_id=google_id,
            oauth_provider=oauth_provider,
            email_verified=True,
            email_verified_at=now,
            avatar_url=avatar_url,
            password_hash=None,
            timezone=institution.timezone or "Europe/London",
            weekly_work_hour_limit=20.0,
        )
        db.add(user)
        db.flush()
    else:
        user = existing_user
        if avatar_url and not user.avatar_url:
            user.avatar_url = avatar_url
        if display_name and not user.display_name:
            user.display_name = display_name
        if not getattr(user, "email_verified", False):
            user.email_verified = True
            user.email_verified_at = now

    membership = InstitutionMembership(
        user_id=user.id,
        institution_id=institution.id,
        role=approved_record.approved_role,
        status="active",
    )
    db.add(membership)
    db.flush()

    if approved_record.approved_role == "student":
        profile = (
            db.query(StudentProfile)
            .filter(
                StudentProfile.institution_id == institution.id,
                StudentProfile.user_id == user.id,
            )
            .first()
        )
        if not profile:
            sn = approved_record.student_number
            if sn:
                taken = (
                    db.query(StudentProfile)
                    .filter(
                        StudentProfile.institution_id == institution.id,
                        func.lower(StudentProfile.student_number) == sn.lower(),
                        StudentProfile.user_id != user.id,
                        StudentProfile.deleted_at.is_(None),
                    )
                    .first()
                )
                if taken:
                    sn = None
            profile = StudentProfile(
                institution_id=institution.id,
                user_id=user.id,
                student_number=sn,
                program=approved_record.program,
                year_of_study=approved_record.year_of_study,
                status="active",
            )
            db.add(profile)

    approved_record.status = "active"
    approved_record.activated_user_id = user.id
    approved_record.activated_at = approved_record.activated_at or now

    db.commit()
    db.refresh(user)
    db.refresh(membership)

    record_audit_log(
        db=db,
        user_id=user.id,
        action="INSTITUTION_ACCESS_ACTIVATED",
        entity_type="institution_membership",
        entity_id=membership.id,
        description=f"Activated {membership.role} membership for institution {institution.id}",
        metadata={"institution_id": institution.id, "role": membership.role},
        request=request,
    )

    return user, membership


def parse_and_validate_student_csv(
    db: Session,
    institution: Institution,
    raw_bytes: bytes,
) -> CsvPreviewOut:
    """Parse uploaded CSV bytes and validate every row against schema, uniqueness, and institution policy."""
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "empty_csv", "message": "Uploaded CSV file is empty."},
        )
    if len(raw_bytes) > CSV_MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail={"code": "file_too_large", "message": "CSV file exceeds the 2 MB size limit."},
        )
    if b"\x00" in raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "malformed_csv", "message": "Binary or malformed CSV file rejected."},
        )

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "malformed_csv", "message": "CSV file must be UTF-8 encoded text."},
        )

    try:
        reader = csv.DictReader(io.StringIO(text))
    except csv.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "malformed_csv", "message": f"Malformed CSV structure: {exc}"},
        )

    if not reader.fieldnames:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "malformed_csv", "message": "CSV file is missing a header row."},
        )

    # Map normalized header names
    header_map: dict[str, str] = {}
    for field in reader.fieldnames:
        if field is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "malformed_csv", "message": "Malformed CSV header detected."},
            )
        norm = field.strip().lower().replace(" ", "_")
        header_map[norm] = field

    if "email" not in header_map:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "missing_email_column", "message": "CSV must contain an 'email' column."},
        )

    raw_rows = list(reader)
    if not raw_rows:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "empty_csv", "message": "CSV file contains no data rows."},
        )
    if len(raw_rows) > CSV_MAX_ROWS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "too_many_rows", "message": f"CSV exceeds maximum of {CSV_MAX_ROWS} rows per import."},
        )

    normalized_inputs: list[tuple[int, CsvImportRowInput, list[str]]] = []
    for idx, raw_row in enumerate(raw_rows, start=2):
        # Reject extra unkeyed columns (ragged malformed rows)
        if None in raw_row:
            normalized_inputs.append(
                (
                    idx,
                    CsvImportRowInput(email=""),
                    ["Malformed CSV row: extra columns without matching headers."],
                )
            )
            continue

        row_errors: list[str] = []

        # Security: reject attempts to supply non-student role or mismatched institution_id
        if "role" in header_map:
            raw_role = (raw_row.get(header_map["role"]) or "").strip().lower()
            if raw_role and raw_role != "student":
                row_errors.append(f"Unsupported role '{raw_role}'. CSV import only permits student records.")
        if "approved_role" in header_map:
            raw_role2 = (raw_row.get(header_map["approved_role"]) or "").strip().lower()
            if raw_role2 and raw_role2 != "student":
                row_errors.append(f"Unsupported role '{raw_role2}'. CSV import only permits student records.")
        if "institution_id" in header_map:
            raw_inst = (raw_row.get(header_map["institution_id"]) or "").strip()
            if raw_inst and raw_inst != str(institution.id):
                row_errors.append(
                    f"Cross-institution value '{raw_inst}' is not allowed; records are strictly bound to institution {institution.id}."
                )
        if "institution_code" in header_map:
            raw_code = (raw_row.get(header_map["institution_code"]) or "").strip().upper()
            if raw_code and raw_code != institution.code.upper():
                row_errors.append(
                    f"Cross-institution code '{raw_code}' is not allowed; records are strictly bound to {institution.code}."
                )

        email_val = normalize_email(raw_row.get(header_map["email"]))
        sn_val = (raw_row.get(header_map["student_number"]) or "").strip() if "student_number" in header_map else None
        sn_val = sn_val or None
        prog_val = (raw_row.get(header_map["program"]) or "").strip() if "program" in header_map else None
        prog_val = prog_val or None

        year_val: Optional[int] = None
        if "year_of_study" in header_map:
            raw_yr = (raw_row.get(header_map["year_of_study"]) or "").strip()
            if raw_yr:
                try:
                    year_val = int(raw_yr)
                    if year_val < 1 or year_val > 10:
                        row_errors.append("year_of_study must be between 1 and 10.")
                        year_val = None
                except ValueError:
                    row_errors.append(f"Invalid year_of_study '{raw_yr}'; must be an integer 1-10.")

        normalized_inputs.append(
            (
                idx,
                CsvImportRowInput(
                    email=email_val or "",
                    student_number=sn_val,
                    program=prog_val,
                    year_of_study=year_val,
                ),
                row_errors,
            )
        )

    return _validate_row_inputs(db, institution, normalized_inputs)


def validate_row_list(
    db: Session,
    institution: Institution,
    rows: list[CsvImportRowInput],
) -> CsvPreviewOut:
    indexed = [(i + 1, r, []) for i, r in enumerate(rows)]
    return _validate_row_inputs(db, institution, indexed)


def _validate_row_inputs(
    db: Session,
    institution: Institution,
    indexed_rows: list[tuple[int, CsvImportRowInput, list[str]]],
) -> CsvPreviewOut:
    existing_approved = {
        r.email: r
        for r in db.query(InstitutionApprovedEmail)
        .filter(InstitutionApprovedEmail.institution_id == institution.id)
        .all()
    }
    existing_student_numbers: dict[str, str] = {}
    for rec in existing_approved.values():
        if rec.student_number and rec.status != "revoked":
            existing_student_numbers[rec.student_number.strip().lower()] = rec.email
    for sp, u in (
        db.query(StudentProfile, User)
        .join(User, User.id == StudentProfile.user_id)
        .filter(
            StudentProfile.institution_id == institution.id,
            StudentProfile.deleted_at.is_(None),
            StudentProfile.student_number.is_not(None),
        )
        .all()
    ):
        if sp.student_number:
            existing_student_numbers[sp.student_number.strip().lower()] = normalize_email(u.email)

    seen_emails: set[str] = set()
    seen_sns: dict[str, str] = {}
    preview_rows: list[CsvRowPreviewOut] = []

    valid_count = 0
    invalid_count = 0
    duplicate_count = 0
    already_approved_count = 0

    for row_num, item, pre_errors in indexed_rows:
        errors = list(pre_errors)
        email = normalize_email(item.email)
        sn = item.student_number.strip() if item.student_number else None
        program = item.program.strip() if item.program else None
        year = item.year_of_study

        if not email:
            errors.append("Email address is required.")
        elif not is_valid_email_format(email):
            errors.append(f"Invalid email format: '{email}'.")
        else:
            ok, _, policy_msg = check_institution_email_policy(institution, email)
            if not ok and policy_msg:
                errors.append(policy_msg)

        if sn:
            if len(sn) > 64 or any(ord(ch) < 32 for ch in sn):
                errors.append("Invalid student_number format.")
            elif not re.match(r"^[A-Za-z0-9._-]+$", sn):
                errors.append("student_number may only contain letters, numbers, dots, underscores, and hyphens.")

        if program and len(program) > 255:
            errors.append("program exceeds 255 characters.")

        row_status: str = "valid"

        if errors:
            row_status = "invalid"
            invalid_count += 1
        elif email in seen_emails:
            row_status = "duplicate_in_file"
            errors.append("Duplicate email within uploaded CSV.")
            duplicate_count += 1
        else:
            # Check student_number conflicts in file or DB
            if sn:
                sn_key = sn.lower()
                if sn_key in seen_sns and seen_sns[sn_key] != email:
                    row_status = "invalid"
                    errors.append(f"Duplicate student_number '{sn}' within uploaded CSV.")
                    invalid_count += 1
                elif sn_key in existing_student_numbers and existing_student_numbers[sn_key] != email:
                    row_status = "invalid"
                    errors.append(
                        f"student_number '{sn}' is already assigned to {existing_student_numbers[sn_key]}."
                    )
                    invalid_count += 1

            if row_status == "valid":
                seen_emails.add(email)
                if sn:
                    seen_sns[sn.lower()] = email

                # Check existing non-student membership role conflict
                existing_user = db.query(User).filter(func.lower(User.email) == email).first()
                if existing_user:
                    mem = (
                        db.query(InstitutionMembership)
                        .filter(
                            InstitutionMembership.institution_id == institution.id,
                            InstitutionMembership.user_id == existing_user.id,
                            InstitutionMembership.deleted_at.is_(None),
                        )
                        .first()
                    )
                    if mem and mem.role != "student":
                        row_status = "invalid"
                        errors.append(f"Account already holds role '{mem.role}' at this institution.")
                        invalid_count += 1

                if row_status == "valid":
                    existing_rec = existing_approved.get(email)
                    if existing_rec and existing_rec.status in ("approved", "active"):
                        row_status = "already_approved"
                        already_approved_count += 1
                    else:
                        valid_count += 1

        preview_rows.append(
            CsvRowPreviewOut(
                row_number=row_num,
                email=email,
                student_number=sn,
                program=program,
                year_of_study=year,
                status=row_status,
                errors=errors,
            )
        )

    official_domain = normalize_institution_domain(getattr(institution, "email_domain", None))
    return CsvPreviewOut(
        institution_id=institution.id,
        email_registration_policy=getattr(institution, "email_registration_policy", "approved_emails"),
        official_email_domain=official_domain,
        total_rows=len(preview_rows),
        valid_count=valid_count,
        invalid_count=invalid_count,
        duplicate_count=duplicate_count,
        already_approved_count=already_approved_count,
        can_import=(invalid_count == 0 and duplicate_count == 0 and (valid_count > 0 or already_approved_count > 0)),
        rows=preview_rows,
    )


def commit_student_import(
    db: Session,
    *,
    institution: Institution,
    preview: CsvPreviewOut,
    admin_user_id: int,
    request: Optional[Request] = None,
) -> CsvImportSummaryOut:
    """
    Transactionally commit validated student roster records.
    Rejects with 422 if ANY invalid or duplicate-in-file rows exist so partial corrupted imports cannot occur.
    Idempotent on already_approved emails for the same institution.
    """
    if preview.invalid_count > 0 or preview.duplicate_count > 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "csv_validation_failed",
                "message": (
                    f"Import aborted: {preview.invalid_count} invalid row(s) and "
                    f"{preview.duplicate_count} duplicate row(s) must be corrected or removed."
                ),
                "preview": preview.model_dump(mode="json"),
            },
        )

    imported_count = 0
    skipped_existing_count = 0
    try:
        for row in preview.rows:
            if row.status == "already_approved":
                skipped_existing_count += 1
                continue

            existing_rec = (
                db.query(InstitutionApprovedEmail)
                .filter(
                    InstitutionApprovedEmail.institution_id == institution.id,
                    InstitutionApprovedEmail.email == row.email,
                )
                .first()
            )
            if existing_rec:
                if existing_rec.status == "revoked":
                    existing_rec.status = "approved"
                    existing_rec.approved_role = "student"
                    existing_rec.student_number = row.student_number
                    existing_rec.program = row.program
                    existing_rec.year_of_study = row.year_of_study
                    existing_rec.source = "csv_import"
                    existing_rec.created_by_user_id = admin_user_id
                    imported_count += 1
                else:
                    skipped_existing_count += 1
            else:
                rec = InstitutionApprovedEmail(
                    institution_id=institution.id,
                    email=row.email,
                    approved_role="student",  # Strictly hardcoded; never accept arbitrary roles
                    student_number=row.student_number,
                    program=row.program,
                    year_of_study=row.year_of_study,
                    status="approved",
                    source="csv_import",
                    created_by_user_id=admin_user_id,
                )
                db.add(rec)
                imported_count += 1

        db.commit()
    except Exception:
        db.rollback()
        raise

    record_audit_log(
        db=db,
        user_id=admin_user_id,
        action="STUDENT_CSV_IMPORTED",
        entity_type="institution",
        entity_id=institution.id,
        description=f"Imported {imported_count} approved student emails ({skipped_existing_count} existing skipped)",
        metadata={
            "institution_id": institution.id,
            "imported_count": imported_count,
            "skipped_existing_count": skipped_existing_count,
        },
        request=request,
    )

    return CsvImportSummaryOut(
        imported_count=imported_count,
        skipped_existing_count=skipped_existing_count,
        total_processed=len(preview.rows),
        institution_id=institution.id,
    )
