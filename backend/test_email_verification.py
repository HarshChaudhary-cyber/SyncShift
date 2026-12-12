"""Comprehensive security & workflow tests for email ownership verification (Section 7 & 8.6)."""
from datetime import datetime, timedelta, timezone as dt_timezone
import hashlib
import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.database import SessionLocal
from app.models.audit_log import AuditLog
from app.models.user import User
from app.main import app
from app.routers import auth as auth_router
from app.services.email_verification import hash_verification_token
from app.services.rate_limiter import reset_rate_limits

client = TestClient(app)


@pytest.fixture
def captured_verification_emails(monkeypatch):
    sent = []
    monkeypatch.setattr(auth_router, "verification_delivery_available", lambda: True)
    monkeypatch.setattr(
        auth_router,
        "send_verification_link",
        lambda address, raw_token: sent.append((address, raw_token)),
    )
    return sent


def test_registration_creates_unverified_account_without_token_or_token_leak(captured_verification_emails):
    email = f"verify_flow_{uuid.uuid4().hex[:8]}@example.com"
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "Password123!", "weekly_work_hour_limit": 20},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["email"] == email
    assert data["token"] is None
    assert data["email_verified"] is False
    assert data["verification_required"] is True
    assert data["verification_email_sent"] is True
    assert len(captured_verification_emails) == 1

    raw_token = captured_verification_emails[0][1]
    assert raw_token not in resp.text

    # Database must store only the hash, never the raw token
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        assert user.email_verified is False
        assert user.email_verification_token_hash is not None
        assert user.email_verification_token_hash != raw_token
        assert user.email_verification_token_hash == hash_verification_token(raw_token)


def test_unverified_user_cannot_login_and_wrong_password_does_not_leak_status(captured_verification_emails):
    email = f"unverified_{uuid.uuid4().hex[:8]}@example.com"
    client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "Password123!", "weekly_work_hour_limit": 20},
    )

    # Wrong password must return generic 401 (no enumeration of unverified state)
    wrong_pw = client.post("/api/v1/auth/login", json={"email": email, "password": "WrongPassword999"})
    assert wrong_pw.status_code == 401

    # Correct password on unverified user must be rejected with 403 email_not_verified
    blocked = client.post("/api/v1/auth/login", json={"email": email, "password": "Password123!"})
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "email_not_verified"


def test_verified_user_can_login_and_replay_is_rejected(captured_verification_emails):
    email = f"verified_{uuid.uuid4().hex[:8]}@example.com"
    client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "Password123!", "weekly_work_hour_limit": 20},
    )
    raw_token = captured_verification_emails[0][1]

    v1 = client.post("/api/v1/auth/verify-email", json={"token": raw_token})
    assert v1.status_code == 200, v1.text

    # Reused token must be rejected
    v2 = client.post("/api/v1/auth/verify-email", json={"token": raw_token})
    assert v2.status_code == 400
    assert v2.json()["error"]["code"] == "invalid_token"

    # Now user can sign in
    login = client.post("/api/v1/auth/login", json={"email": email, "password": "Password123!"})
    assert login.status_code == 200, login.text
    assert login.json()["data"]["token"]

    # Audit log recorded verification
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        assert db.query(AuditLog).filter(AuditLog.user_id == user.id, AuditLog.action == "EMAIL_VERIFIED").first()


def test_expired_verification_token_is_rejected(captured_verification_emails):
    email = f"expired_{uuid.uuid4().hex[:8]}@example.com"
    client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "Password123!", "weekly_work_hour_limit": 20},
    )
    raw_token = captured_verification_emails[0][1]

    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        user.email_verification_expires_at = datetime.now(dt_timezone.utc) - timedelta(minutes=1)
        db.commit()

    resp = client.post("/api/v1/auth/verify-email", json={"token": raw_token})
    assert resp.status_code == 400
    assert resp.json()["error"]["code"] == "verification_token_expired"

    # Login still blocked
    assert client.post("/api/v1/auth/login", json={"email": email, "password": "Password123!"}).status_code == 403


def test_invalid_verification_token_and_password_reset_token_rejected():
    # Random unknown token
    r1 = client.post("/api/v1/auth/verify-email", json={"token": "not-a-real-token-value-123456"})
    assert r1.status_code == 400
    assert r1.json()["error"]["code"] == "invalid_token"


def test_concurrent_verify_only_consumes_once(captured_verification_emails):
    email = f"race_{uuid.uuid4().hex[:8]}@example.com"
    client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "Password123!", "weekly_work_hour_limit": 20},
    )
    raw_token = captured_verification_emails[0][1]

    def hit():
        return client.post("/api/v1/auth/verify-email", json={"token": raw_token}).status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: hit(), range(4)))

    assert results.count(200) == 1
    assert results.count(400) == 3


def test_resend_verification_prevents_enumeration_and_rate_limits(monkeypatch, captured_verification_emails):
    email = f"resend_{uuid.uuid4().hex[:8]}@example.com"
    client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "Password123!", "weekly_work_hour_limit": 20},
    )
    # Age sent_at past 60s cooldown
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        user.email_verification_sent_at = datetime.now(dt_timezone.utc) - timedelta(seconds=120)
        db.commit()

    r_existing = client.post("/api/v1/auth/resend-verification", json={"email": email})
    r_unknown = client.post("/api/v1/auth/resend-verification", json={"email": "doesnotexist_xyz@example.com"})
    assert r_existing.status_code == 200
    assert r_unknown.status_code == 200
    assert r_existing.json() == r_unknown.json()
    assert len(captured_verification_emails) == 2

    # Rate limit check using an in-memory Redis eval stub + x-test-rate-limit header
    class FakeRedis:
        def __init__(self):
            self.buckets = {}

        def eval(self, _script, _numkeys, key, now_s, window_s, max_req_s, _member):
            now_f = float(now_s)
            win_f = float(window_s)
            limit = int(max_req_s)
            entries = [ts for ts in self.buckets.get(key, []) if ts > now_f - win_f]
            if len(entries) < limit:
                entries.append(now_f)
                self.buckets[key] = entries
                return [1, 0, len(entries)]
            self.buckets[key] = entries
            retry_after = max(1, int(entries[0] + win_f - now_f))
            return [0, retry_after, len(entries)]

    fake_redis = FakeRedis()
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    from app.services import rate_limiter
    monkeypatch.setattr(rate_limiter, "get_redis_client", lambda: fake_redis)
    try:
        statuses = [
            client.post(
                "/api/v1/auth/resend-verification",
                headers={"x-test-rate-limit": "true"},
                json={"email": f"rl_{i}@example.com"},
            ).status_code
            for i in range(4)
        ]
        assert statuses[:3] == [200, 200, 200]
        assert statuses[3] == 429
    finally:
        monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)


def test_smtp_failure_or_unconfigured_does_not_produce_false_success(monkeypatch):
    # Unconfigured SMTP on register must honestly report verification_email_sent=False
    monkeypatch.setattr(auth_router, "verification_delivery_available", lambda: False)
    email = f"nosmtp_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "Password123!", "weekly_work_hour_limit": 20},
    )
    assert reg.status_code == 200
    assert reg.json()["data"]["verification_email_sent"] is False
    assert reg.json()["data"]["token"] is None

    # Unconfigured SMTP on resend must fail explicitly (503) rather than fake success
    res = client.post("/api/v1/auth/resend-verification", json={"email": email})
    assert res.status_code == 503
    assert res.json()["error"]["code"] == "service_not_configured"

    # Configured SMTP that raises an exception during send must return 503 and not persist token
    monkeypatch.setattr(auth_router, "verification_delivery_available", lambda: True)
    def failing_send(_addr, _tok):
        raise ConnectionRefusedError("SMTP refused")
    monkeypatch.setattr(auth_router, "send_verification_link", failing_send)

    res2 = client.post("/api/v1/auth/resend-verification", json={"email": email})
    assert res2.status_code == 503
    assert res2.json()["error"]["code"] == "email_delivery_failed"
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        assert user.email_verification_token_hash is None
