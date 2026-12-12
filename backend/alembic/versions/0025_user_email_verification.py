"""Add email ownership verification columns to users while preserving existing accounts."""
from alembic import op
import sqlalchemy as sa

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = {c["name"] for c in insp.get_columns("users")}
    indexes = {idx["name"] for idx in insp.get_indexes("users")}

    # Existing users predating email verification retain access (server_default=true).
    if "email_verified" not in cols:
        op.add_column("users", sa.Column("email_verified", sa.Boolean(), nullable=False, server_default=sa.true()))
    if "email_verified_at" not in cols:
        op.add_column("users", sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True))
    if "email_verification_token_hash" not in cols:
        op.add_column("users", sa.Column("email_verification_token_hash", sa.String(length=128), nullable=True))
    if "email_verification_expires_at" not in cols:
        op.add_column("users", sa.Column("email_verification_expires_at", sa.DateTime(timezone=True), nullable=True))
    if "email_verification_sent_at" not in cols:
        op.add_column("users", sa.Column("email_verification_sent_at", sa.DateTime(timezone=True), nullable=True))
    if "ix_users_email_verification_token_hash" not in indexes:
        op.create_index(
            "ix_users_email_verification_token_hash",
            "users",
            ["email_verification_token_hash"],
            unique=False,
        )


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = {c["name"] for c in insp.get_columns("users")}
    indexes = {idx["name"] for idx in insp.get_indexes("users")}

    if "ix_users_email_verification_token_hash" in indexes:
        op.drop_index("ix_users_email_verification_token_hash", table_name="users")
    for col in (
        "email_verification_sent_at",
        "email_verification_expires_at",
        "email_verification_token_hash",
        "email_verified_at",
        "email_verified",
    ):
        if col in cols:
            op.drop_column("users", col)
