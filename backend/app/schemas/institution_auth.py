"""Pydantic schemas for institution-approved student registration, passwordless auth, and email-change workflows."""
from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field


EmailRegistrationPolicy = Literal["approved_emails", "institutional_domain_only"]


class ApprovedEmailCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    email: EmailStr
    approved_role: Literal["student", "professor"] = "student"
    student_number: Optional[str] = Field(default=None, max_length=64)
    program: Optional[str] = Field(default=None, max_length=255)
    year_of_study: Optional[int] = Field(default=None, ge=1, le=10)


class ApprovedEmailUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    status: Optional[Literal["approved", "active", "revoked"]] = None
    student_number: Optional[str] = Field(default=None, max_length=64)
    program: Optional[str] = Field(default=None, max_length=255)
    year_of_study: Optional[int] = Field(default=None, ge=1, le=10)


class ApprovedEmailOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    email: str
    approved_role: str
    student_number: Optional[str] = None
    program: Optional[str] = None
    year_of_study: Optional[int] = None
    status: str
    source: str
    created_by_user_id: Optional[int] = None
    activated_user_id: Optional[int] = None
    activated_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class CsvRowPreviewOut(BaseModel):
    row_number: int
    email: str
    student_number: Optional[str] = None
    program: Optional[str] = None
    year_of_study: Optional[int] = None
    status: Literal["valid", "invalid", "duplicate_in_file", "already_approved"]
    errors: list[str] = Field(default_factory=list)


class CsvPreviewOut(BaseModel):
    institution_id: int
    email_registration_policy: str
    official_email_domain: Optional[str] = None
    total_rows: int
    valid_count: int
    invalid_count: int
    duplicate_count: int
    already_approved_count: int
    can_import: bool
    rows: list[CsvRowPreviewOut]


class CsvImportRowInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    email: str = Field(..., min_length=3, max_length=255)
    student_number: Optional[str] = Field(default=None, max_length=64)
    program: Optional[str] = Field(default=None, max_length=255)
    year_of_study: Optional[int] = Field(default=None, ge=1, le=10)


class CsvRowsCommitRequest(BaseModel):
    rows: list[CsvImportRowInput] = Field(..., min_length=1, max_length=2000)


class CsvImportSummaryOut(BaseModel):
    imported_count: int
    skipped_existing_count: int
    total_processed: int
    institution_id: int


class PasswordlessRequestIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    email: EmailStr
    institution_id: Optional[int] = None
    captcha_token: Optional[str] = None


class PasswordlessVerifyIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    token: Optional[str] = Field(default=None, min_length=16, max_length=512)
    email: Optional[EmailStr] = None
    otp: Optional[str] = Field(default=None, min_length=6, max_length=6)
    institution_id: Optional[int] = None


class InstitutionSelectIn(BaseModel):
    selection_token: str = Field(..., min_length=16, max_length=1024)
    institution_id: int


class GoogleLinkRequestIn(BaseModel):
    id_token: str = Field(..., min_length=1)


class GoogleLinkConfirmIn(BaseModel):
    id_token: str = Field(..., min_length=1)
    password: Optional[str] = None


class AccessRequestCreateIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    institution_id: int
    email: EmailStr
    full_name: Optional[str] = Field(default=None, max_length=255)
    student_number: Optional[str] = Field(default=None, max_length=64)
    program: Optional[str] = Field(default=None, max_length=255)
    note: Optional[str] = Field(default=None, max_length=500)
    captcha_token: Optional[str] = None


class AccessRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    email: str
    full_name: Optional[str] = None
    student_number: Optional[str] = None
    program: Optional[str] = None
    note: Optional[str] = None
    status: str
    decision_reason: Optional[str] = None
    decided_by_user_id: Optional[int] = None
    decided_at: Optional[datetime] = None
    created_at: datetime


class AccessRequestDecisionIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    decision: Literal["approve", "reject"]
    reason: Optional[str] = Field(default=None, max_length=500)


class EmailChangeRequestCreateIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    proposed_email: EmailStr
    reason: Optional[str] = Field(default=None, max_length=500)


class EmailChangeVerifyIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    request_id: Optional[int] = None
    otp: Optional[str] = Field(default=None, min_length=6, max_length=6)
    token: Optional[str] = Field(default=None, min_length=16, max_length=512)


class EmailChangeApprovalItemOut(BaseModel):
    institution_id: int
    institution_name: Optional[str] = None
    status: str
    decision_reason: Optional[str] = None
    decided_at: Optional[datetime] = None


class EmailChangeRequestOut(BaseModel):
    id: int
    user_id: int
    institution_id: Optional[int] = None
    current_email: str
    proposed_email: str
    reason: Optional[str] = None
    new_email_verified: bool
    new_email_verified_at: Optional[datetime] = None
    status: str
    decision_reason: Optional[str] = None
    decided_at: Optional[datetime] = None
    created_at: datetime
    approvals: list[EmailChangeApprovalItemOut] = Field(default_factory=list)


class AdminEmailChangeRequestOut(BaseModel):
    approval_id: int
    request_id: int
    user_id: int
    user_name: Optional[str] = None
    current_email: str
    proposed_email: str
    reason: Optional[str] = None
    new_email_verified: bool
    new_email_verified_at: Optional[datetime] = None
    request_status: str
    approval_status: str
    decision_reason: Optional[str] = None
    decided_by_user_id: Optional[int] = None
    decided_at: Optional[datetime] = None
    total_institutions_required: int
    approved_institutions_count: int
    created_at: datetime


class EmailChangeDecisionIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    decision: Literal["approve", "reject"]
    reason: Optional[str] = Field(default=None, max_length=500)
