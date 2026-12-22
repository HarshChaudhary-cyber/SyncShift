"""Models for institution-approved registration, passwordless auth, access requests, and admin-approved email changes."""
from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import relationship

from app.database import Base


class InstitutionApprovedEmail(Base):
    __tablename__ = "institution_approved_emails"

    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, index=True, autoincrement=True)
    institution_id = Column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("institutions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    email = Column(String(255), nullable=False, index=True)
    approved_role = Column(String(32), nullable=False, default="student")  # 'student' | 'professor'
    student_number = Column(String(64), nullable=True)
    program = Column(String(255), nullable=True)
    year_of_study = Column(Integer, nullable=True)
    status = Column(String(32), nullable=False, default="approved")  # 'approved' | 'active' | 'revoked'
    source = Column(String(32), nullable=False, default="manual")  # 'manual' | 'csv_import' | 'access_request' | 'migration_backfill' | 'invitation'
    created_by_user_id = Column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    activated_user_id = Column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    activated_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    __table_args__ = (
        UniqueConstraint("institution_id", "email", name="uq_institution_approved_email"),
    )

    institution = relationship("Institution")
    created_by = relationship("User", foreign_keys=[created_by_user_id])
    activated_user = relationship("User", foreign_keys=[activated_user_id])


class PasswordlessAuthChallenge(Base):
    __tablename__ = "passwordless_auth_challenges"

    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, index=True, autoincrement=True)
    email = Column(String(255), nullable=False, index=True)
    institution_id = Column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("institutions.id", ondelete="CASCADE"),
        nullable=True,
    )
    purpose = Column(String(32), nullable=False, default="login")  # 'login' | 'institution_select'
    token_hash = Column(String(128), nullable=False, unique=True, index=True)
    otp_hash = Column(String(128), nullable=True)
    otp_salt = Column(String(64), nullable=True)
    attempts = Column(Integer, nullable=False, default=0)
    max_attempts = Column(Integer, nullable=False, default=5)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    consumed_at = Column(DateTime(timezone=True), nullable=True)
    invalidated_at = Column(DateTime(timezone=True), nullable=True)
    sent_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class UserEmailChangeRequest(Base):
    __tablename__ = "user_email_change_requests"

    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, index=True, autoincrement=True)
    user_id = Column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    institution_id = Column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("institutions.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    current_email = Column(String(255), nullable=False)
    proposed_email = Column(String(255), nullable=False, index=True)
    reason = Column(String(500), nullable=True)

    new_email_verified = Column(Boolean, nullable=False, default=False)
    new_email_verified_at = Column(DateTime(timezone=True), nullable=True)
    verification_token_hash = Column(String(128), nullable=True, index=True)
    verification_otp_hash = Column(String(128), nullable=True)
    verification_otp_salt = Column(String(64), nullable=True)
    verification_expires_at = Column(DateTime(timezone=True), nullable=True)
    verification_sent_at = Column(DateTime(timezone=True), nullable=True)
    verification_attempts = Column(Integer, nullable=False, default=0)

    status = Column(
        String(32),
        nullable=False,
        default="pending_verification",
    )  # 'pending_verification' | 'pending_approval' | 'approved' | 'rejected' | 'cancelled'
    decided_by_user_id = Column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    decision_reason = Column(String(500), nullable=True)
    decided_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    user = relationship("User", foreign_keys=[user_id])
    institution = relationship("Institution", foreign_keys=[institution_id])
    decided_by = relationship("User", foreign_keys=[decided_by_user_id])
    approvals = relationship("EmailChangeApproval", back_populates="request", cascade="all, delete-orphan")


class EmailChangeApproval(Base):
    __tablename__ = "email_change_approvals"

    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, index=True, autoincrement=True)
    request_id = Column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("user_email_change_requests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    institution_id = Column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("institutions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    status = Column(String(32), nullable=False, default="pending")  # 'pending' | 'approved' | 'rejected'
    decided_by_user_id = Column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    decision_reason = Column(String(500), nullable=True)
    decided_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    __table_args__ = (
        UniqueConstraint("request_id", "institution_id", name="uq_email_change_approval_req_inst"),
    )

    request = relationship("UserEmailChangeRequest", back_populates="approvals")
    institution = relationship("Institution")
    decided_by = relationship("User", foreign_keys=[decided_by_user_id])


class InstitutionAccessRequest(Base):
    __tablename__ = "institution_access_requests"

    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, index=True, autoincrement=True)
    institution_id = Column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("institutions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    email = Column(String(255), nullable=False, index=True)
    full_name = Column(String(255), nullable=True)
    student_number = Column(String(64), nullable=True)
    program = Column(String(255), nullable=True)
    note = Column(String(500), nullable=True)
    status = Column(String(32), nullable=False, default="pending")  # 'pending' | 'approved' | 'rejected'
    decided_by_user_id = Column(
        BigInteger().with_variant(Integer, "sqlite"),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    decision_reason = Column(String(500), nullable=True)
    decided_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    institution = relationship("Institution")
    decided_by = relationship("User", foreign_keys=[decided_by_user_id])
