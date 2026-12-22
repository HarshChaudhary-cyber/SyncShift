"""Administrator endpoints for institution email policies, approved student rosters, CSV bulk import, access requests, and email-change approvals."""
from datetime import datetime, timezone as dt_timezone
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Path, Query, Request, UploadFile, status
from fastapi.responses import PlainTextResponse
from sqlalchemy import func, update
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import InstitutionContext, require_institution_admin
from app.models.institution import Institution, InstitutionMembership
from app.models.institution_auth import (
    EmailChangeApproval,
    InstitutionAccessRequest,
    InstitutionApprovedEmail,
    UserEmailChangeRequest,
)
from app.models.notification import NotificationLog
from app.models.student_profile import StudentProfile
from app.models.user import User
from app.schemas.common import DataResponse
from app.schemas.institution_auth import (
    AccessRequestDecisionIn,
    AccessRequestOut,
    AdminEmailChangeRequestOut,
    ApprovedEmailCreate,
    ApprovedEmailOut,
    ApprovedEmailUpdate,
    CsvImportSummaryOut,
    CsvPreviewOut,
    CsvRowsCommitRequest,
    EmailChangeDecisionIn,
)
from app.services.audit import record_audit_log
from app.services.email_verification import send_email_change_decision_email
from app.services.institution_auth import (
    ALLOWED_APPROVED_ROLES,
    check_institution_email_policy,
    commit_student_import,
    normalize_email,
    parse_and_validate_student_csv,
    validate_row_list,
)

router = APIRouter(prefix="/institutions/{institution_id}", tags=["Institution Auth Admin"])


@router.get("/approved-emails", response_model=DataResponse[list[ApprovedEmailOut]])
def list_approved_emails(
    q: str = Query(default="", max_length=120),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    context: InstitutionContext = Depends(require_institution_admin),
    db: Session = Depends(get_db),
):
    query = db.query(InstitutionApprovedEmail).filter(
        InstitutionApprovedEmail.institution_id == context.institution_id
    )
    if q.strip():
        like = f"%{q.strip().lower()}%"
        query = query.filter(
            (InstitutionApprovedEmail.email.ilike(like))
            | (InstitutionApprovedEmail.student_number.ilike(like))
            | (InstitutionApprovedEmail.program.ilike(like))
        )
    if status_filter and status_filter in ("approved", "active", "revoked"):
        query = query.filter(InstitutionApprovedEmail.status == status_filter)
    rows = query.order_by(InstitutionApprovedEmail.created_at.desc(), InstitutionApprovedEmail.id.desc()).all()
    return DataResponse(data=[ApprovedEmailOut.model_validate(r) for r in rows])


@router.post("/approved-emails", response_model=DataResponse[ApprovedEmailOut], status_code=status.HTTP_201_CREATED)
def create_approved_email(
    body: ApprovedEmailCreate,
    request: Request,
    context: InstitutionContext = Depends(require_institution_admin),
    db: Session = Depends(get_db),
):
    if body.approved_role not in ALLOWED_APPROVED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "invalid_role", "message": "Only student or professor roles may be approved here."},
        )

    norm_email = normalize_email(str(body.email))
    ok, code, msg = check_institution_email_policy(context.institution, norm_email)
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": code, "message": msg},
        )

    if body.student_number:
        sn_lower = body.student_number.strip().lower()
        sn_conflict = (
            db.query(InstitutionApprovedEmail)
            .filter(
                InstitutionApprovedEmail.institution_id == context.institution_id,
                func.lower(InstitutionApprovedEmail.student_number) == sn_lower,
                InstitutionApprovedEmail.email != norm_email,
                InstitutionApprovedEmail.status != "revoked",
            )
            .first()
        )
        if not sn_conflict:
            sn_conflict = (
                db.query(StudentProfile)
                .join(User, User.id == StudentProfile.user_id)
                .filter(
                    StudentProfile.institution_id == context.institution_id,
                    func.lower(StudentProfile.student_number) == sn_lower,
                    func.lower(User.email) != norm_email,
                    StudentProfile.deleted_at.is_(None),
                )
                .first()
            )
        if sn_conflict:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "student_number_exists", "message": "Student number is already assigned in this institution."},
            )

    existing = (
        db.query(InstitutionApprovedEmail)
        .filter(
            InstitutionApprovedEmail.institution_id == context.institution_id,
            InstitutionApprovedEmail.email == norm_email,
        )
        .first()
    )
    if existing:
        if existing.status != "revoked":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "already_approved", "message": "This email is already on the institution's approved list."},
            )
        existing.status = "approved"
        existing.approved_role = body.approved_role
        existing.student_number = body.student_number
        existing.program = body.program
        existing.year_of_study = body.year_of_study
        existing.created_by_user_id = context.user_id
        existing.source = "manual"
        db.commit()
        db.refresh(existing)
        record_audit_log(
            db=db,
            user_id=context.user_id,
            action="APPROVED_EMAIL_REACTIVATED",
            entity_type="institution_approved_email",
            entity_id=existing.id,
            description=f"Re-approved {norm_email} for institution {context.institution_id}",
            request=request,
        )
        return DataResponse(data=ApprovedEmailOut.model_validate(existing))

    rec = InstitutionApprovedEmail(
        institution_id=context.institution_id,
        email=norm_email,
        approved_role=body.approved_role,
        student_number=body.student_number,
        program=body.program,
        year_of_study=body.year_of_study,
        status="approved",
        source="manual",
        created_by_user_id=context.user_id,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)

    record_audit_log(
        db=db,
        user_id=context.user_id,
        action="APPROVED_EMAIL_ADDED",
        entity_type="institution_approved_email",
        entity_id=rec.id,
        description=f"Approved {norm_email} ({rec.approved_role}) for institution {context.institution_id}",
        request=request,
    )
    return DataResponse(data=ApprovedEmailOut.model_validate(rec))


@router.patch("/approved-emails/{record_id}", response_model=DataResponse[ApprovedEmailOut])
def update_approved_email(
    body: ApprovedEmailUpdate,
    request: Request,
    record_id: int = Path(...),
    context: InstitutionContext = Depends(require_institution_admin),
    db: Session = Depends(get_db),
):
    rec = (
        db.query(InstitutionApprovedEmail)
        .filter(
            InstitutionApprovedEmail.id == record_id,
            InstitutionApprovedEmail.institution_id == context.institution_id,
        )
        .first()
    )
    if not rec:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "not_found", "message": "Approved email record not found."},
        )

    if body.student_number is not None:
        sn_clean = body.student_number.strip() or None
        if sn_clean:
            conflict = (
                db.query(InstitutionApprovedEmail)
                .filter(
                    InstitutionApprovedEmail.institution_id == context.institution_id,
                    func.lower(InstitutionApprovedEmail.student_number) == sn_clean.lower(),
                    InstitutionApprovedEmail.id != rec.id,
                    InstitutionApprovedEmail.status != "revoked",
                )
                .first()
            )
            if conflict:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={"code": "student_number_exists", "message": "Student number is already assigned."},
                )
        rec.student_number = sn_clean
    if body.program is not None:
        rec.program = body.program.strip() or None
    if body.year_of_study is not None:
        rec.year_of_study = body.year_of_study
    if body.status is not None:
        rec.status = body.status
        if rec.activated_user_id and rec.approved_role == "student":
            mem = (
                db.query(InstitutionMembership)
                .filter(
                    InstitutionMembership.institution_id == context.institution_id,
                    InstitutionMembership.user_id == rec.activated_user_id,
                    InstitutionMembership.role == "student",
                    InstitutionMembership.deleted_at.is_(None),
                )
                .first()
            )
            if mem:
                mem.status = "inactive" if body.status == "revoked" else "active"

    db.commit()
    db.refresh(rec)

    record_audit_log(
        db=db,
        user_id=context.user_id,
        action="APPROVED_EMAIL_UPDATED",
        entity_type="institution_approved_email",
        entity_id=rec.id,
        description=f"Updated approved email {rec.email} status={rec.status}",
        request=request,
    )
    return DataResponse(data=ApprovedEmailOut.model_validate(rec))


@router.delete("/approved-emails/{record_id}", response_model=DataResponse[dict])
def delete_approved_email(
    request: Request,
    record_id: int = Path(...),
    context: InstitutionContext = Depends(require_institution_admin),
    db: Session = Depends(get_db),
):
    rec = (
        db.query(InstitutionApprovedEmail)
        .filter(
            InstitutionApprovedEmail.id == record_id,
            InstitutionApprovedEmail.institution_id == context.institution_id,
        )
        .first()
    )
    if not rec:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "not_found", "message": "Approved email record not found."},
        )

    email_label = rec.email
    if rec.activated_user_id and rec.approved_role == "student":
        mem = (
            db.query(InstitutionMembership)
            .filter(
                InstitutionMembership.institution_id == context.institution_id,
                InstitutionMembership.user_id == rec.activated_user_id,
                InstitutionMembership.role == "student",
                InstitutionMembership.deleted_at.is_(None),
            )
            .first()
        )
        if mem:
            mem.status = "inactive"
    db.delete(rec)
    db.commit()

    record_audit_log(
        db=db,
        user_id=context.user_id,
        action="APPROVED_EMAIL_REMOVED",
        entity_type="institution_approved_email",
        entity_id=record_id,
        description=f"Removed approved email {email_label} from institution {context.institution_id}",
        request=request,
    )
    return DataResponse(data={"deleted": True})


@router.get("/approved-emails/csv-template")
def download_csv_template(
    context: InstitutionContext = Depends(require_institution_admin),
):
    domain = (context.institution.email_domain or "university.edu").strip().lstrip("@")
    content = (
        "email,student_number,program,year_of_study\n"
        f"student.one@{domain},2026001,Computer Science,1\n"
        "student.personal@gmail.com,2026002,Data Science,2\n"
    )
    return PlainTextResponse(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="syncshift-student-import-template.csv"'},
    )


@router.post("/approved-emails/csv-preview", response_model=DataResponse[CsvPreviewOut])
async def preview_csv_import(
    file: UploadFile = File(...),
    context: InstitutionContext = Depends(require_institution_admin),
    db: Session = Depends(get_db),
):
    raw_bytes = await file.read()
    preview = parse_and_validate_student_csv(db, context.institution, raw_bytes)
    return DataResponse(data=preview)


@router.post("/approved-emails/csv-import", response_model=DataResponse[CsvImportSummaryOut])
async def import_csv_file(
    request: Request,
    file: UploadFile = File(...),
    context: InstitutionContext = Depends(require_institution_admin),
    db: Session = Depends(get_db),
):
    raw_bytes = await file.read()
    preview = parse_and_validate_student_csv(db, context.institution, raw_bytes)
    summary = commit_student_import(
        db,
        institution=context.institution,
        preview=preview,
        admin_user_id=context.user_id,
        request=request,
    )
    return DataResponse(data=summary)


@router.post("/approved-emails/csv-import-rows", response_model=DataResponse[CsvImportSummaryOut])
def import_validated_csv_rows(
    body: CsvRowsCommitRequest,
    request: Request,
    context: InstitutionContext = Depends(require_institution_admin),
    db: Session = Depends(get_db),
):
    preview = validate_row_list(db, context.institution, body.rows)
    summary = commit_student_import(
        db,
        institution=context.institution,
        preview=preview,
        admin_user_id=context.user_id,
        request=request,
    )
    return DataResponse(data=summary)


# ---------------------------------------------------------------------------
# Access Requests (Unapproved Students Requesting Approval)
# ---------------------------------------------------------------------------

@router.get("/access-requests", response_model=DataResponse[list[AccessRequestOut]])
def list_access_requests(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    context: InstitutionContext = Depends(require_institution_admin),
    db: Session = Depends(get_db),
):
    query = db.query(InstitutionAccessRequest).filter(
        InstitutionAccessRequest.institution_id == context.institution_id
    )
    if status_filter and status_filter in ("pending", "approved", "rejected"):
        query = query.filter(InstitutionAccessRequest.status == status_filter)
    rows = query.order_by(InstitutionAccessRequest.created_at.desc(), InstitutionAccessRequest.id.desc()).all()
    return DataResponse(data=[AccessRequestOut.model_validate(r) for r in rows])


@router.post("/access-requests/{request_id}/decision", response_model=DataResponse[AccessRequestOut])
def decide_access_request(
    body: AccessRequestDecisionIn,
    request: Request,
    request_id: int = Path(...),
    context: InstitutionContext = Depends(require_institution_admin),
    db: Session = Depends(get_db),
):
    req_row = (
        db.query(InstitutionAccessRequest)
        .filter(
            InstitutionAccessRequest.id == request_id,
            InstitutionAccessRequest.institution_id == context.institution_id,
        )
        .first()
    )
    if not req_row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "not_found", "message": "Access request not found."},
        )
    if req_row.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "already_decided", "message": f"Access request was already {req_row.status}."},
        )

    now = datetime.now(dt_timezone.utc)
    if body.decision == "approve":
        ok, code, msg = check_institution_email_policy(context.institution, req_row.email)
        if not ok:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": code, "message": msg},
            )
        existing_approved = (
            db.query(InstitutionApprovedEmail)
            .filter(
                InstitutionApprovedEmail.institution_id == context.institution_id,
                InstitutionApprovedEmail.email == req_row.email,
            )
            .first()
        )
        if existing_approved:
            if existing_approved.status == "revoked":
                existing_approved.status = "approved"
                existing_approved.approved_role = "student"
                existing_approved.student_number = existing_approved.student_number or req_row.student_number
                existing_approved.program = existing_approved.program or req_row.program
                existing_approved.source = "access_request"
                existing_approved.created_by_user_id = context.user_id
        else:
            db.add(
                InstitutionApprovedEmail(
                    institution_id=context.institution_id,
                    email=req_row.email,
                    approved_role="student",
                    student_number=req_row.student_number,
                    program=req_row.program,
                    status="approved",
                    source="access_request",
                    created_by_user_id=context.user_id,
                )
            )
        req_row.status = "approved"
    else:
        req_row.status = "rejected"

    req_row.decision_reason = body.reason
    req_row.decided_by_user_id = context.user_id
    req_row.decided_at = now
    db.commit()
    db.refresh(req_row)

    record_audit_log(
        db=db,
        user_id=context.user_id,
        action=f"ACCESS_REQUEST_{req_row.status.upper()}",
        entity_type="institution_access_request",
        entity_id=req_row.id,
        description=f"{req_row.status.capitalize()} access request for {req_row.email}",
        request=request,
    )
    return DataResponse(data=AccessRequestOut.model_validate(req_row))


# ---------------------------------------------------------------------------
# Admin-Controlled Email Change Approvals
# ---------------------------------------------------------------------------

@router.get("/email-change-requests", response_model=DataResponse[list[AdminEmailChangeRequestOut]])
def list_institution_email_change_requests(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    context: InstitutionContext = Depends(require_institution_admin),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(EmailChangeApproval, UserEmailChangeRequest, User)
        .join(UserEmailChangeRequest, UserEmailChangeRequest.id == EmailChangeApproval.request_id)
        .join(User, User.id == UserEmailChangeRequest.user_id)
        .filter(EmailChangeApproval.institution_id == context.institution_id)
        .order_by(UserEmailChangeRequest.created_at.desc(), EmailChangeApproval.id.desc())
        .all()
    )

    out: list[AdminEmailChangeRequestOut] = []
    for approval, req, u in rows:
        if status_filter == "pending" and (approval.status != "pending" or req.status not in ("pending_verification", "pending_approval")):
            continue
        if status_filter == "decided" and approval.status == "pending":
            continue

        all_approvals = (
            db.query(EmailChangeApproval)
            .filter(EmailChangeApproval.request_id == req.id)
            .all()
        )
        out.append(
            AdminEmailChangeRequestOut(
                approval_id=approval.id,
                request_id=req.id,
                user_id=req.user_id,
                user_name=u.display_name or u.name,
                current_email=req.current_email,
                proposed_email=req.proposed_email,
                reason=req.reason,
                new_email_verified=bool(req.new_email_verified),
                new_email_verified_at=req.new_email_verified_at,
                request_status=req.status,
                approval_status=approval.status,
                decision_reason=approval.decision_reason or req.decision_reason,
                decided_by_user_id=approval.decided_by_user_id,
                decided_at=approval.decided_at,
                total_institutions_required=len(all_approvals),
                approved_institutions_count=sum(1 for a in all_approvals if a.status == "approved"),
                created_at=req.created_at,
            )
        )
    return DataResponse(data=out)


@router.post("/email-change-requests/{request_id}/decision", response_model=DataResponse[AdminEmailChangeRequestOut])
def decide_email_change_request(
    body: EmailChangeDecisionIn,
    request: Request,
    request_id: int = Path(...),
    context: InstitutionContext = Depends(require_institution_admin),
    db: Session = Depends(get_db),
):
    approval = (
        db.query(EmailChangeApproval)
        .filter(
            EmailChangeApproval.request_id == request_id,
            EmailChangeApproval.institution_id == context.institution_id,
        )
        .first()
    )
    if not approval:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "not_found", "message": "Email change request not found for this institution."},
        )

    req = db.query(UserEmailChangeRequest).filter(UserEmailChangeRequest.id == request_id).first()
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "not_found", "message": "Email change request not found."},
        )

    if req.user_id == context.user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "self_approval_forbidden", "message": "Administrators cannot approve or reject their own email change request."},
        )

    if approval.status != "pending" or req.status in ("approved", "rejected", "cancelled"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "already_decided", "message": "This email change request has already been decided."},
        )

    target_user = db.query(User).filter(User.id == req.user_id).first()
    if not target_user or target_user.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "user_inactive", "message": "Cannot process email change for a deleted or missing account."},
        )

    now = datetime.now(dt_timezone.utc)

    if body.decision == "reject":
        changed = db.execute(
            update(EmailChangeApproval)
            .where(
                EmailChangeApproval.id == approval.id,
                EmailChangeApproval.status == "pending",
            )
            .values(
                status="rejected",
                decided_by_user_id=context.user_id,
                decision_reason=body.reason,
                decided_at=now,
            )
        )
        if changed.rowcount != 1:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "already_decided", "message": "Request was already processed."},
            )
        req.status = "rejected"
        req.decided_by_user_id = context.user_id
        req.decision_reason = body.reason
        req.decided_at = now
        req.verification_token_hash = None
        req.verification_otp_hash = None
        req.verification_otp_salt = None
        db.add(
            NotificationLog(
                user_id=target_user.id,
                institution_id=context.institution_id,
                type="EMAIL_CHANGE_REJECTED",
                priority="IMPORTANT",
                channel="in_app",
                title="Email change request rejected",
                body=(
                    f"Your request to change your email to {req.proposed_email} was rejected."
                    + (f" Reason: {body.reason}" if body.reason else "")
                ),
                action_url="/settings?category=account",
            )
        )
        db.commit()
        send_email_change_decision_email(req.current_email, req.proposed_email, approved=False, reason=body.reason)
        record_audit_log(
            db=db,
            user_id=context.user_id,
            action="EMAIL_CHANGE_REJECTED",
            entity_type="user_email_change_request",
            entity_id=req.id,
            description=f"Rejected email change for user {target_user.id}: {req.current_email} -> {req.proposed_email}",
            metadata={"institution_id": context.institution_id, "target_user_id": target_user.id},
            request=request,
        )
    else:
        # Approval validations
        if not req.new_email_verified or req.status != "pending_approval":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "new_email_unverified", "message": "The proposed email address has not been verified by the user yet."},
            )

        active_mem = (
            db.query(InstitutionMembership)
            .filter(
                InstitutionMembership.user_id == target_user.id,
                InstitutionMembership.institution_id == context.institution_id,
                InstitutionMembership.deleted_at.is_(None),
                InstitutionMembership.status == "active",
            )
            .first()
        )
        if not active_mem:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "membership_inactive", "message": "User no longer holds an active membership in this institution."},
            )

        ok, code, msg = check_institution_email_policy(context.institution, req.proposed_email)
        if not ok:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": code, "message": msg},
            )

        conflict_user = (
            db.query(User)
            .filter(
                func.lower(User.email) == req.proposed_email,
                User.id != target_user.id,
            )
            .first()
        )
        if conflict_user:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "email_exists", "message": "Proposed email is already associated with another account."},
            )

        # Conditional update on this institution's approval row
        changed = db.execute(
            update(EmailChangeApproval)
            .where(
                EmailChangeApproval.id == approval.id,
                EmailChangeApproval.status == "pending",
            )
            .values(
                status="approved",
                decided_by_user_id=context.user_id,
                decision_reason=body.reason,
                decided_at=now,
            )
        )
        if changed.rowcount != 1:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "already_decided", "message": "Request was already processed."},
            )
        db.flush()

        all_approvals = (
            db.query(EmailChangeApproval)
            .filter(EmailChangeApproval.request_id == req.id)
            .all()
        )
        pending_others = [a for a in all_approvals if a.status == "pending"]

        if pending_others:
            db.add(
                NotificationLog(
                    user_id=target_user.id,
                    institution_id=context.institution_id,
                    type="EMAIL_CHANGE_PARTIAL_APPROVAL",
                    priority="INFO",
                    channel="in_app",
                    title="Email change partially approved",
                    body=(
                        f"{context.institution.name} approved your email change to {req.proposed_email}. "
                        f"Waiting for {len(pending_others)} remaining institution approval(s)."
                    ),
                    action_url="/settings?category=account",
                )
            )
            db.commit()
            record_audit_log(
                db=db,
                user_id=context.user_id,
                action="EMAIL_CHANGE_INSTITUTION_APPROVED",
                entity_type="user_email_change_request",
                entity_id=req.id,
                description=f"Approved email change step for user {target_user.id} (awaiting other institutions)",
                metadata={"institution_id": context.institution_id, "target_user_id": target_user.id},
                request=request,
            )
        else:
            # Verify ALL affected institutions' email policies before applying global User.email change
            for a in all_approvals:
                inst = db.get(Institution, a.institution_id)
                if not inst or inst.deleted_at is not None or not inst.is_active:
                    db.rollback()
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail={"code": "institution_unavailable", "message": "An affected institution is inactive."},
                    )
                ok_a, code_a, msg_a = check_institution_email_policy(inst, req.proposed_email)
                if not ok_a:
                    db.rollback()
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail={"code": code_a, "message": msg_a},
                    )

            old_email = target_user.email
            # Transactionally update primary email, preserve user.id & OAuth provider IDs, revoke existing sessions
            target_user.email = req.proposed_email
            target_user.email_verified = True
            target_user.email_verified_at = now
            target_user.email_verification_token_hash = None
            target_user.email_verification_expires_at = None
            target_user.password_reset_jti = None
            target_user.session_version = (target_user.session_version or 0) + 1

            # Update approved roster records consistently across affected institutions
            for a in all_approvals:
                old_rec = (
                    db.query(InstitutionApprovedEmail)
                    .filter(
                        InstitutionApprovedEmail.institution_id == a.institution_id,
                        InstitutionApprovedEmail.email == normalize_email(old_email),
                    )
                    .first()
                )
                new_rec = (
                    db.query(InstitutionApprovedEmail)
                    .filter(
                        InstitutionApprovedEmail.institution_id == a.institution_id,
                        InstitutionApprovedEmail.email == req.proposed_email,
                    )
                    .first()
                )
                if old_rec and not new_rec:
                    old_rec.email = req.proposed_email
                    old_rec.activated_user_id = target_user.id
                elif old_rec and new_rec and old_rec.id != new_rec.id:
                    new_rec.status = "active"
                    new_rec.activated_user_id = target_user.id
                    new_rec.activated_at = now
                    db.delete(old_rec)

            req.status = "approved"
            req.decided_by_user_id = context.user_id
            req.decision_reason = body.reason
            req.decided_at = now
            req.verification_token_hash = None
            req.verification_otp_hash = None
            req.verification_otp_salt = None

            db.add(
                NotificationLog(
                    user_id=target_user.id,
                    institution_id=context.institution_id,
                    type="EMAIL_CHANGE_APPROVED",
                    priority="IMPORTANT",
                    channel="in_app",
                    title="Registered email updated",
                    body=(
                        f"Your email change from {old_email} to {req.proposed_email} has been approved. "
                        "Please sign in again using your new email address."
                    ),
                    action_url="/login",
                )
            )
            db.commit()
            send_email_change_decision_email(old_email, req.proposed_email, approved=True, reason=body.reason)
            record_audit_log(
                db=db,
                user_id=context.user_id,
                action="EMAIL_CHANGE_APPROVED",
                entity_type="user_email_change_request",
                entity_id=req.id,
                description=f"Approved email change for user {target_user.id}: {old_email} -> {req.proposed_email}",
                metadata={
                    "institution_id": context.institution_id,
                    "target_user_id": target_user.id,
                    "old_email": old_email,
                    "new_email": req.proposed_email,
                },
                request=request,
            )

    db.refresh(approval)
    db.refresh(req)
    all_approvals = db.query(EmailChangeApproval).filter(EmailChangeApproval.request_id == req.id).all()
    return DataResponse(
        data=AdminEmailChangeRequestOut(
            approval_id=approval.id,
            request_id=req.id,
            user_id=req.user_id,
            user_name=target_user.display_name or target_user.name,
            current_email=req.current_email,
            proposed_email=req.proposed_email,
            reason=req.reason,
            new_email_verified=bool(req.new_email_verified),
            new_email_verified_at=req.new_email_verified_at,
            request_status=req.status,
            approval_status=approval.status,
            decision_reason=approval.decision_reason or req.decision_reason,
            decided_by_user_id=approval.decided_by_user_id,
            decided_at=approval.decided_at,
            total_institutions_required=len(all_approvals),
            approved_institutions_count=sum(1 for a in all_approvals if a.status == "approved"),
            created_at=req.created_at,
        )
    )
