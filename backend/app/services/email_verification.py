"""Trusted, configured delivery and token helpers for email ownership verification."""
import hashlib
import secrets
import smtplib
from datetime import datetime, timedelta, timezone as dt_timezone
from email.message import EmailMessage

from app.config import settings

VERIFICATION_PURPOSE = "email_verification"


def hash_verification_token(raw_token: str) -> str:
    """Hash a raw verification token with domain separation; never persist raw tokens."""
    return hashlib.sha256(f"{VERIFICATION_PURPOSE}:{raw_token}".encode("utf-8")).hexdigest()


def generate_verification_token() -> tuple[str, str, datetime]:
    """Generate a cryptographically random token, its SHA-256 hash, and UTC expiration."""
    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_verification_token(raw_token)
    expires_at = datetime.now(dt_timezone.utc) + timedelta(
        hours=max(1, settings.EMAIL_VERIFICATION_TOKEN_HOURS)
    )
    return raw_token, token_hash, expires_at


def verification_public_url() -> str | None:
    return settings.EMAIL_VERIFICATION_PUBLIC_URL or settings.PASSWORD_RESET_PUBLIC_URL


def verification_delivery_available() -> bool:
    return bool(
        settings.SMTP_HOST
        and settings.SMTP_FROM
        and settings.SMTP_USER
        and settings.SMTP_PASS
        and verification_public_url()
    )


def send_verification_link(address: str, raw_token: str) -> None:
    if not verification_delivery_available():
        raise RuntimeError("Email verification SMTP is not configured")
    origin = verification_public_url().rstrip("/")
    message = EmailMessage()
    message["Subject"] = "Verify your SyncShift email address"
    message["From"] = settings.SMTP_FROM
    message["To"] = address
    verify_url = f"{origin}/verify-email?token={raw_token}"
    message.set_content(
        "Welcome to SyncShift.\n\n"
        f"Open {verify_url} to verify your email address.\n\n"
        f"This link expires in {settings.EMAIL_VERIFICATION_TOKEN_HOURS} hours and can only be used once. "
        "If you did not create this account, you can ignore this email."
    )
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
        server.starttls()
        server.login(settings.SMTP_USER, settings.SMTP_PASS)
        server.send_message(message)
