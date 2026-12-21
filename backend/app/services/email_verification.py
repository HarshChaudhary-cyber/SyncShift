"""Trusted, configured delivery and cryptographic token/OTP helpers for email verification, passwordless auth, and email changes."""
import hashlib
import hmac
import secrets
import smtplib
from datetime import datetime, timedelta, timezone as dt_timezone
from email.message import EmailMessage
from typing import Optional

from app.config import settings

VERIFICATION_PURPOSE = "email_verification"
PASSWORDLESS_PURPOSE = "passwordless_login"
EMAIL_CHANGE_PURPOSE = "email_change_verification"


def hash_purpose_token(purpose: str, raw_token: str) -> str:
    """Hash a raw token with explicit domain separation; never persist raw tokens."""
    return hashlib.sha256(f"{purpose}:{raw_token}".encode("utf-8")).hexdigest()


def hash_verification_token(raw_token: str) -> str:
    """Hash a raw verification token with domain separation; never persist raw tokens."""
    return hash_purpose_token(VERIFICATION_PURPOSE, raw_token)


def generate_otp_salt() -> str:
    return secrets.token_hex(16)


def generate_6_digit_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_otp(purpose: str, raw_otp: str, salt: str) -> str:
    """Keyed HMAC-SHA256 hash for short numeric OTPs to protect against offline brute force."""
    key = (settings.JWT_SECRET or settings.SECRET_KEY).encode("utf-8")
    msg = f"{purpose}:{salt}:{raw_otp.strip()}".encode("utf-8")
    return hmac.new(key, msg, hashlib.sha256).hexdigest()


def verify_otp_hash(purpose: str, raw_otp: str, salt: str, expected_hash: str) -> bool:
    if not raw_otp or not salt or not expected_hash:
        return False
    candidate = hash_otp(purpose, raw_otp, salt)
    return hmac.compare_digest(candidate, expected_hash)


def generate_verification_token() -> tuple[str, str, datetime]:
    """Generate a cryptographically random token, its SHA-256 hash, and UTC expiration."""
    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_verification_token(raw_token)
    expires_at = datetime.now(dt_timezone.utc) + timedelta(
        hours=max(1, settings.EMAIL_VERIFICATION_TOKEN_HOURS)
    )
    return raw_token, token_hash, expires_at


def generate_short_token_and_otp(
    purpose: str,
    expires_minutes: int = 10,
) -> tuple[str, str, str, str, str, datetime]:
    """Generate (raw_token, token_hash, raw_otp, otp_hash, otp_salt, expires_at)."""
    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_purpose_token(purpose, raw_token)
    raw_otp = generate_6_digit_otp()
    otp_salt = generate_otp_salt()
    otp_hash = hash_otp(purpose, raw_otp, otp_salt)
    expires_at = datetime.now(dt_timezone.utc) + timedelta(minutes=expires_minutes)
    return raw_token, token_hash, raw_otp, otp_hash, otp_salt, expires_at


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


def _send_smtp_email(to_address: str, subject: str, body: str) -> None:
    if not verification_delivery_available():
        raise RuntimeError("Email SMTP delivery is not configured")
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = settings.SMTP_FROM
    message["To"] = to_address
    message.set_content(body)
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
        server.starttls()
        server.login(settings.SMTP_USER, settings.SMTP_PASS)
        server.send_message(message)


def send_verification_link(address: str, raw_token: str) -> None:
    origin = verification_public_url().rstrip("/")
    verify_url = f"{origin}/verify-email?token={raw_token}"
    _send_smtp_email(
        address,
        "Verify your SyncShift email address",
        (
            "Welcome to SyncShift.\n\n"
            f"Open {verify_url} to verify your email address.\n\n"
            f"This link expires in {settings.EMAIL_VERIFICATION_TOKEN_HOURS} hours and can only be used once. "
            "If you did not create this account, you can ignore this email."
        ),
    )


def send_passwordless_login_email(
    address: str,
    raw_token: str,
    raw_otp: str,
    expires_minutes: int = 10,
) -> None:
    origin = verification_public_url().rstrip("/")
    magic_url = f"{origin}/login?magic_token={raw_token}"
    _send_smtp_email(
        address,
        "Your SyncShift sign-in link and verification code",
        (
            "Use either the one-time sign-in link or the 6-digit verification code below to access SyncShift.\n\n"
            f"One-time sign-in link: {magic_url}\n"
            f"6-digit verification code: {raw_otp}\n\n"
            f"Both expire in {expires_minutes} minutes and can only be used once. "
            "If you did not request this sign-in, you can ignore this email."
        ),
    )


def send_email_change_verification_email(
    address: str,
    raw_token: str,
    raw_otp: str,
    expires_minutes: int = 15,
) -> None:
    origin = verification_public_url().rstrip("/")
    verify_url = f"{origin}/settings?category=account&email_change_token={raw_token}"
    _send_smtp_email(
        address,
        "Confirm your new SyncShift email address",
        (
            "You requested to update your SyncShift registered email address to this address.\n\n"
            f"Verification code: {raw_otp}\n"
            f"Or open this one-time link while signed in: {verify_url}\n\n"
            f"This code and link expire in {expires_minutes} minutes. "
            "Your registered email will not change until an institution administrator approves your request."
        ),
    )


def send_email_change_decision_email(
    old_address: str,
    new_address: str,
    approved: bool,
    reason: Optional[str] = None,
) -> None:
    """Best-effort notification to affected addresses when SMTP is configured."""
    if not verification_delivery_available():
        return
    reason_line = f"\nReason: {reason}" if reason else ""
    if approved:
        subject = "Your SyncShift registered email was updated"
        body = (
            f"An institution administrator approved updating your SyncShift registered email "
            f"from {old_address} to {new_address}.{reason_line}\n\n"
            "Existing sessions have been signed out for security. Please sign in again using your updated email."
        )
        for target in {old_address, new_address}:
            try:
                _send_smtp_email(target, subject, body)
            except Exception:
                pass
    else:
        subject = "Your SyncShift email change request was rejected"
        body = (
            f"Your request to change your SyncShift email from {old_address} to {new_address} was rejected."
            f"{reason_line}\n\n"
            f"Your registered email remains {old_address}."
        )
        try:
            _send_smtp_email(old_address, subject, body)
        except Exception:
            pass
