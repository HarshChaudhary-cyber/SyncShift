"""Add institution email policies, approved student emails, passwordless auth challenges, access requests, and email-change approvals."""
from alembic import op
import sqlalchemy as sa

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    tables = set(insp.get_table_names())

    # 1. Institution email registration policy (default preserves existing accounts & personal/institutional emails)
    inst_cols = {c["name"] for c in insp.get_columns("institutions")}
    if "email_registration_policy" not in inst_cols:
        op.add_column(
            "institutions",
            sa.Column(
                "email_registration_policy",
                sa.String(length=64),
                nullable=False,
                server_default="approved_emails",
            ),
        )

    # 2. Approved student emails / roster table
    if "institution_approved_emails" not in tables:
        op.create_table(
            "institution_approved_emails",
            sa.Column("id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), primary_key=True, autoincrement=True),
            sa.Column(
                "institution_id",
                sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                sa.ForeignKey("institutions.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("email", sa.String(length=255), nullable=False),
            sa.Column("approved_role", sa.String(length=32), nullable=False, server_default="student"),
            sa.Column("student_number", sa.String(length=64), nullable=True),
            sa.Column("program", sa.String(length=255), nullable=True),
            sa.Column("year_of_study", sa.Integer(), nullable=True),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="approved"),
            sa.Column("source", sa.String(length=32), nullable=False, server_default="manual"),
            sa.Column(
                "created_by_user_id",
                sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column(
                "activated_user_id",
                sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("activated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.UniqueConstraint("institution_id", "email", name="uq_institution_approved_email"),
        )
        op.create_index("ix_institution_approved_emails_institution_id", "institution_approved_emails", ["institution_id"])
        op.create_index("ix_institution_approved_emails_email", "institution_approved_emails", ["email"])

    # 3. Passwordless login challenges (magic link + OTP)
    if "passwordless_auth_challenges" not in tables:
        op.create_table(
            "passwordless_auth_challenges",
            sa.Column("id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), primary_key=True, autoincrement=True),
            sa.Column("email", sa.String(length=255), nullable=False),
            sa.Column(
                "institution_id",
                sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                sa.ForeignKey("institutions.id", ondelete="CASCADE"),
                nullable=True,
            ),
            sa.Column("purpose", sa.String(length=32), nullable=False, server_default="login"),
            sa.Column("token_hash", sa.String(length=128), nullable=False, unique=True),
            sa.Column("otp_hash", sa.String(length=128), nullable=True),
            sa.Column("otp_salt", sa.String(length=64), nullable=True),
            sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="5"),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("invalidated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("sent_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_passwordless_auth_challenges_email", "passwordless_auth_challenges", ["email"])
        op.create_index("ix_passwordless_auth_challenges_token_hash", "passwordless_auth_challenges", ["token_hash"])

    # 4. User email-change requests
    if "user_email_change_requests" not in tables:
        op.create_table(
            "user_email_change_requests",
            sa.Column("id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), primary_key=True, autoincrement=True),
            sa.Column(
                "user_id",
                sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "institution_id",
                sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                sa.ForeignKey("institutions.id", ondelete="CASCADE"),
                nullable=True,
            ),
            sa.Column("current_email", sa.String(length=255), nullable=False),
            sa.Column("proposed_email", sa.String(length=255), nullable=False),
            sa.Column("reason", sa.String(length=500), nullable=True),
            sa.Column("new_email_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("new_email_verified_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("verification_token_hash", sa.String(length=128), nullable=True),
            sa.Column("verification_otp_hash", sa.String(length=128), nullable=True),
            sa.Column("verification_otp_salt", sa.String(length=64), nullable=True),
            sa.Column("verification_expires_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("verification_sent_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("verification_attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="pending_verification"),
            sa.Column(
                "decided_by_user_id",
                sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("decision_reason", sa.String(length=500), nullable=True),
            sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_user_email_change_requests_user_id", "user_email_change_requests", ["user_id"])
        op.create_index("ix_user_email_change_requests_institution_id", "user_email_change_requests", ["institution_id"])
        op.create_index("ix_user_email_change_requests_proposed_email", "user_email_change_requests", ["proposed_email"])
        op.create_index(
            "ix_user_email_change_requests_verification_token_hash",
            "user_email_change_requests",
            ["verification_token_hash"],
        )

    # 5. Per-institution email-change approvals (supports single & multi-institution accounts)
    if "email_change_approvals" not in tables:
        op.create_table(
            "email_change_approvals",
            sa.Column("id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), primary_key=True, autoincrement=True),
            sa.Column(
                "request_id",
                sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                sa.ForeignKey("user_email_change_requests.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "institution_id",
                sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                sa.ForeignKey("institutions.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="pending"),
            sa.Column(
                "decided_by_user_id",
                sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("decision_reason", sa.String(length=500), nullable=True),
            sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.UniqueConstraint("request_id", "institution_id", name="uq_email_change_approval_req_inst"),
        )
        op.create_index("ix_email_change_approvals_request_id", "email_change_approvals", ["request_id"])
        op.create_index("ix_email_change_approvals_institution_id", "email_change_approvals", ["institution_id"])

    # 6. Institution access requests (when unapproved student requests access)
    if "institution_access_requests" not in tables:
        op.create_table(
            "institution_access_requests",
            sa.Column("id", sa.BigInteger().with_variant(Integer := sa.Integer(), "sqlite"), primary_key=True, autoincrement=True),
            sa.Column(
                "institution_id",
                sa.BigInteger().with_variant(Integer, "sqlite"),
                sa.ForeignKey("institutions.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("email", sa.String(length=255), nullable=False),
            sa.Column("full_name", sa.String(length=255), nullable=True),
            sa.Column("student_number", sa.String(length=64), nullable=True),
            sa.Column("program", sa.String(length=255), nullable=True),
            sa.Column("note", sa.String(length=500), nullable=True),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="pending"),
            sa.Column(
                "decided_by_user_id",
                sa.BigInteger().with_variant(Integer, "sqlite"),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("decision_reason", sa.String(length=500), nullable=True),
            sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_institution_access_requests_institution_id", "institution_access_requests", ["institution_id"])
        op.create_index("ix_institution_access_requests_email", "institution_access_requests", ["email"])

    # 7. Safely backfill approved student records ONLY from existing active student memberships
    rows = bind.execute(
        sa.text(
            """
            SELECT
                m.institution_id,
                LOWER(TRIM(u.email)) AS norm_email,
                m.user_id,
                sp.student_number,
                sp.program,
                sp.year_of_study
            FROM institution_memberships m
            JOIN users u ON u.id = m.user_id
            JOIN institutions i ON i.id = m.institution_id
            LEFT JOIN student_profiles sp
                ON sp.institution_id = m.institution_id
                AND sp.user_id = m.user_id
                AND sp.deleted_at IS NULL
            WHERE m.role = 'student'
              AND m.status = 'active'
              AND m.deleted_at IS NULL
              AND u.deleted_at IS NULL
              AND i.deleted_at IS NULL
              AND u.email IS NOT NULL
            """
        )
    ).fetchall()

    for row in rows:
        exists = bind.execute(
            sa.text(
                "SELECT id FROM institution_approved_emails WHERE institution_id = :inst_id AND email = :email"
            ),
            {"inst_id": row[0], "email": row[1]},
        ).first()
        if not exists:
            bind.execute(
                sa.text(
                    """
                    INSERT INTO institution_approved_emails (
                        institution_id, email, approved_role, student_number, program, year_of_study,
                        status, source, activated_user_id, activated_at
                    )
                    VALUES (
                        :inst_id, :email, 'student', :student_number, :program, :year_of_study,
                        'active', 'migration_backfill', :user_id, CURRENT_TIMESTAMP
                    )
                    """
                ),
                {
                    "inst_id": row[0],
                    "email": row[1],
                    "student_number": row[3],
                    "program": row[4],
                    "year_of_study": row[5],
                    "user_id": row[2],
                },
            )


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    tables = set(insp.get_table_names())

    for tbl in (
        "institution_access_requests",
        "email_change_approvals",
        "user_email_change_requests",
        "passwordless_auth_challenges",
        "institution_approved_emails",
    ):
        if tbl in tables:
            op.drop_table(tbl)

    inst_cols = {c["name"] for c in insp.get_columns("institutions")}
    if "email_registration_policy" in inst_cols:
        op.drop_column("institutions", "email_registration_policy")
