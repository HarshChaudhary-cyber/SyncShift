"""
Comprehensive test suite for SyncShift Institution-Approved Passwordless Authentication,
Google OAuth policy enforcement, Email Fallback (Magic Link + OTP), Bulk CSV Student Import,
Access Requests, and Admin-Controlled Email Changes.
"""
from datetime import datetime, timedelta, timezone as dt_timezone
import io
import uuid
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.database import SessionLocal
from app.dependencies import create_access_token
from app.main import app
from app.models.audit_log import AuditLog
from app.models.institution import Institution, InstitutionMembership
from app.models.institution_auth import (
    InstitutionAccessRequest,
    InstitutionApprovedEmail,
    PasswordlessAuthChallenge,
    UserEmailChangeRequest,
)
from app.models.notification import NotificationLog
from app.models.student_profile import StudentProfile
from app.models.study_task import StudyTask
from app.models.time_block import TimeBlock
from app.models.user import User
from app.routers import auth as auth_router
from app.routers.auth import hash_password
from app.services.institution_auth import clear_resend_cooldowns_for_tests

client = TestClient(app)


@pytest.fixture(autouse=True)
def _reset_cooldowns():
    clear_resend_cooldowns_for_tests()
    yield
    clear_resend_cooldowns_for_tests()


def _create_user_and_token(
    email: str,
    *,
    password: str | None = "Password123!",
    google_id: str | None = None,
    email_verified: bool = True,
    deleted: bool = False,
) -> tuple[User, str]:
    with SessionLocal() as db:
        u = User(
            name=email.split("@")[0],
            display_name=email.split("@")[0],
            email=email.lower(),
            password_hash=hash_password(password) if password else None,
            google_id=google_id,
            oauth_provider="google" if google_id else None,
            email_verified=email_verified,
            deleted_at=datetime.now(dt_timezone.utc) if deleted else None,
            timezone="Europe/London",
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        tok = create_access_token(u.id, u.email, u.session_version)
        return u, tok


def _create_institution(
    *,
    name: str,
    code: str,
    email_domain: str | None = None,
    policy: str = "approved_emails",
    admin_user_id: int | None = None,
    admin_role: str = "admin",
) -> Institution:
    with SessionLocal() as db:
        inst = Institution(
            name=name,
            code=code,
            email_domain=email_domain,
            email_registration_policy=policy,
            timezone="Europe/London",
            is_active=True,
        )
        db.add(inst)
        db.flush()
        if admin_user_id is not None:
            db.add(
                InstitutionMembership(
                    user_id=admin_user_id,
                    institution_id=inst.id,
                    role=admin_role,
                    status="active",
                )
            )
        db.commit()
        db.refresh(inst)
        return inst


# ---------------------------------------------------------------------------
# 1. Google Authentication & Institution Policy Tests
# ---------------------------------------------------------------------------

def test_google_token_cryptographic_claim_checks():
    """Verify invalid, expired, bad audience, bad issuer, and unverified email are rejected."""
    uid = uuid.uuid4().hex[:8]

    class Claims(dict):
        def validate(self):
            pass

    def run_with_claims(claims_obj):
        with (
            patch.object(settings, "ENV", "development"),
            patch.object(settings, "GOOGLE_CLIENT_ID", "expected-client-id"),
            patch("app.services.oauth_service._get_cached_jwks", return_value=object()),
            patch("app.services.oauth_service.jwt.decode", return_value=claims_obj),
        ):
            return client.post("/api/v1/auth/oauth/google", json={"id_token": "signed-jwt-token"})

    # Wrong audience
    r_aud = run_with_claims(Claims({
        "sub": f"sub_{uid}", "email": f"u_{uid}@gmail.com", "email_verified": True,
        "aud": "wrong-client-id", "iss": "https://accounts.google.com",
    }))
    assert r_aud.status_code == 401

    # Wrong issuer
    r_iss = run_with_claims(Claims({
        "sub": f"sub_{uid}", "email": f"u_{uid}@gmail.com", "email_verified": True,
        "aud": "expected-client-id", "iss": "https://evil-issuer.example",
    }))
    assert r_iss.status_code == 401

    # Unverified email
    r_unv = run_with_claims(Claims({
        "sub": f"sub_{uid}", "email": f"u_{uid}@gmail.com", "email_verified": False,
        "aud": "expected-client-id", "iss": "https://accounts.google.com",
    }))
    assert r_unv.status_code == 401

    # Expired token (claims.validate raises + fallback tokeninfo fails)
    class ExpiredClaims(dict):
        def validate(self):
            raise ValueError("expired")

    class FakeResp:
        def __init__(self, code):
            self.status_code = code

        def json(self):
            return {}

    class FakeClient:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def get(self, *args, **kwargs):
            return FakeResp(400)

    with (
        patch.object(settings, "ENV", "development"),
        patch.object(settings, "GOOGLE_CLIENT_ID", "expected-client-id"),
        patch("app.services.oauth_service._get_cached_jwks", return_value=object()),
        patch("app.services.oauth_service.jwt.decode", return_value=ExpiredClaims()),
        patch("app.services.oauth_service.httpx.AsyncClient", return_value=FakeClient()),
    ):
        r_exp = client.post("/api/v1/auth/oauth/google", json={"id_token": "expired-jwt"})
    assert r_exp.status_code == 401


def test_google_unapproved_student_rejected_and_no_session_created():
    uid = uuid.uuid4().hex[:8]
    _, admin_tok = _create_user_and_token(f"adm_{uid}@uni.edu")
    with SessionLocal() as db:
        adm = db.query(User).filter_by(email=f"adm_{uid}@uni.edu").one()
        inst = _create_institution(name=f"Uni {uid}", code=f"U{uid[:6].upper()}", admin_user_id=adm.id)

    unapproved_email = f"stranger_{uid}@gmail.com"
    tok = f"mock_google_:gsub_{uid}:{unapproved_email}:Stranger:pic"

    r = client.post(
        "/api/v1/auth/oauth/google",
        json={"id_token": tok, "institution_id": inst.id, "require_institution": True},
    )
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "institution_approval_required"

    # Also rejected when require_institution=True without institution_id
    r2 = client.post("/api/v1/auth/oauth/google", json={"id_token": tok, "require_institution": True})
    assert r2.status_code == 403

    # Ensure no user or membership was created
    with SessionLocal() as db:
        assert db.query(User).filter_by(email=unapproved_email).first() is None


def test_google_approved_personal_gmail_and_institutional_email_workflows():
    uid = uuid.uuid4().hex[:8]
    adm_user, adm_tok = _create_user_and_token(f"adm2_{uid}@college.edu")
    inst = _create_institution(
        name=f"College {uid}",
        code=f"COL{uid[:5].upper()}",
        email_domain="college.edu",
        policy="approved_emails",
        admin_user_id=adm_user.id,
    )
    headers = {"Authorization": f"Bearer {adm_tok}"}

    personal_email = f"personal_{uid}@gmail.com"
    inst_email = f"official_{uid}@college.edu"

    # Admin approves personal Gmail and official college email
    assert client.post(
        f"/api/v1/institutions/{inst.id}/approved-emails",
        headers=headers,
        json={"email": personal_email, "student_number": f"SN1_{uid}", "program": "CS", "year_of_study": 2},
    ).status_code == 201
    assert client.post(
        f"/api/v1/institutions/{inst.id}/approved-emails",
        headers=headers,
        json={"email": inst_email, "student_number": f"SN2_{uid}"},
    ).status_code == 201

    # Personal Gmail logs in via Google -> provisioned as student
    r1 = client.post(
        "/api/v1/auth/oauth/google",
        json={"id_token": f"mock_google_:gp_{uid}:{personal_email}:Personal Student:pic", "institution_id": inst.id},
    )
    assert r1.status_code == 200, r1.text
    d1 = r1.json()["data"]
    assert d1["institution_id"] == inst.id
    assert d1["institution_role"] == "student"
    assert d1["token"]

    # Official email logs in via Google -> provisioned as student
    r2 = client.post(
        "/api/v1/auth/oauth/google",
        json={"id_token": f"mock_google_:gi_{uid}:{inst_email}:Official Student:pic", "institution_id": inst.id},
    )
    assert r2.status_code == 200
    assert r2.json()["data"]["institution_role"] == "student"


def test_institutional_domain_only_policy_and_spoofing_protection():
    uid = uuid.uuid4().hex[:8]
    adm_user, adm_tok = _create_user_and_token(f"adm3_{uid}@college.edu")
    inst = _create_institution(
        name=f"Strict {uid}",
        code=f"STR{uid[:5].upper()}",
        email_domain=None,
        policy="institutional_domain_only",
        admin_user_id=adm_user.id,
    )
    headers = {"Authorization": f"Bearer {adm_tok}"}

    # Fail closed when official domain is NOT configured
    with SessionLocal() as db:
        db.add(InstitutionApprovedEmail(institution_id=inst.id, email=f"a_{uid}@college.edu", approved_role="student", status="approved"))
        db.commit()
    r_unconf = client.post(
        "/api/v1/auth/oauth/google",
        json={"id_token": f"mock_google_:gu_{uid}:a_{uid}@college.edu:User:pic", "institution_id": inst.id},
    )
    assert r_unconf.status_code == 403
    assert r_unconf.json()["error"]["code"] == "institutional_domain_not_configured"

    # Admin configures official domain
    assert client.patch(
        f"/api/v1/institutions/{inst.id}",
        headers=headers,
        json={"email_domain": "college.edu", "email_registration_policy": "institutional_domain_only"},
    ).status_code == 200

    # Personal Gmail rejected even if pre-existing approved record exists
    with SessionLocal() as db:
        db.add(InstitutionApprovedEmail(institution_id=inst.id, email=f"p_{uid}@gmail.com", approved_role="student", status="approved"))
        db.commit()
    r_gmail = client.post(
        "/api/v1/auth/oauth/google",
        json={"id_token": f"mock_google_:gg_{uid}:p_{uid}@gmail.com:P:pic", "institution_id": inst.id},
    )
    assert r_gmail.status_code == 403
    assert r_gmail.json()["error"]["code"] == "institutional_domain_required"

    # Domain spoofing attempts must fail exact domain check
    for spoof in (f"s_{uid}@college.edu.evil.com", f"s_{uid}@mycollege.edu", f"college.edu@gmail.com"):
        r_add = client.post(f"/api/v1/institutions/{inst.id}/approved-emails", headers=headers, json={"email": spoof})
        assert r_add.status_code == 422

    # Mismatched Google hosted-domain (hd) claim rejected
    r_hd = client.post(
        "/api/v1/auth/oauth/google",
        json={
            "id_token": f"mock_google_hd_:ghd_{uid}:a_{uid}@college.edu:other.edu:Spoof:pic",
            "institution_id": inst.id,
        },
    )
    assert r_hd.status_code == 403
    assert r_hd.json()["error"]["code"] == "institutional_domain_mismatch"

    # Matching hd claim + approved institutional email succeeds
    r_ok = client.post(
        "/api/v1/auth/oauth/google",
        json={
            "id_token": f"mock_google_hd_:ghdok_{uid}:a_{uid}@college.edu:college.edu:Legit:pic",
            "institution_id": inst.id,
        },
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["data"]["institution_role"] == "student"


def test_google_account_linking_and_inactive_deleted_protection():
    uid = uuid.uuid4().hex[:8]
    email = f"linkuser_{uid}@gmail.com"
    u, tok = _create_user_and_token(email, password="Password123!")

    # Attempting Google login with unlinked email must NOT auto-link
    g_tok = f"mock_google_:glink_{uid}:{email}:Link User:pic"
    r_auto = client.post("/api/v1/auth/oauth/google", json={"id_token": g_tok})
    assert r_auto.status_code == 409
    assert r_auto.json()["error"]["code"] == "email_exists"

    # Explicit authenticated linking succeeds
    r_link = client.post(
        "/api/v1/auth/oauth/google/link",
        headers={"Authorization": f"Bearer {tok}"},
        json={"id_token": g_tok},
    )
    assert r_link.status_code == 200

    # Now Google sign-in resolves via stable google_id
    r_login = client.post("/api/v1/auth/oauth/google", json={"id_token": g_tok})
    assert r_login.status_code == 200
    assert r_login.json()["data"]["user_id"] == u.id

    # Deleted account cannot log back in via Google
    with SessionLocal() as db:
        db_u = db.get(User, u.id)
        db_u.deleted_at = datetime.now(dt_timezone.utc)
        db.commit()
    assert client.post("/api/v1/auth/oauth/google", json={"id_token": g_tok}).status_code == 401


def test_google_cross_institution_and_multi_institution_selection():
    uid = uuid.uuid4().hex[:8]
    adm1, _ = _create_user_and_token(f"a1_{uid}@u1.edu")
    adm2, _ = _create_user_and_token(f"a2_{uid}@u2.edu")
    inst1 = _create_institution(name=f"Inst1 {uid}", code=f"I1_{uid[:5]}", admin_user_id=adm1.id)
    inst2 = _create_institution(name=f"Inst2 {uid}", code=f"I2_{uid[:5]}", admin_user_id=adm2.id)
    shared_email = f"multi_{uid}@gmail.com"
    only_inst1_email = f"only1_{uid}@gmail.com"

    with SessionLocal() as db:
        db.add_all([
            InstitutionApprovedEmail(institution_id=inst1.id, email=shared_email, approved_role="student", status="approved"),
            InstitutionApprovedEmail(institution_id=inst2.id, email=shared_email, approved_role="student", status="approved"),
            InstitutionApprovedEmail(institution_id=inst1.id, email=only_inst1_email, approved_role="student", status="approved"),
        ])
        db.commit()

    # Cross-institution denial: only1 approved at Inst1 cannot enter Inst2
    r_cross = client.post(
        "/api/v1/auth/oauth/google",
        json={"id_token": f"mock_google_:g1_{uid}:{only_inst1_email}:Only1:pic", "institution_id": inst2.id},
    )
    assert r_cross.status_code == 403

    # Multi-institution selection: no silent first match, no JWT before selection
    r_multi = client.post(
        "/api/v1/auth/oauth/google",
        json={"id_token": f"mock_google_:gm_{uid}:{shared_email}:Multi:pic", "require_institution": True},
    )
    assert r_multi.status_code == 200
    d_multi = r_multi.json()["data"]
    assert d_multi["requires_institution_selection"] is True
    assert d_multi["token"] is None
    assert len(d_multi["institutions"]) == 2
    sel_tok = d_multi["selection_token"]

    # Complete selection for Inst2
    r_sel = client.post(
        "/api/v1/auth/select-institution",
        json={"selection_token": sel_tok, "institution_id": inst2.id},
    )
    assert r_sel.status_code == 200
    assert r_sel.json()["data"]["institution_id"] == inst2.id
    assert r_sel.json()["data"]["token"]

    # Replaying selection token must fail
    assert client.post(
        "/api/v1/auth/select-institution",
        json={"selection_token": sel_tok, "institution_id": inst1.id},
    ).status_code == 401


# ---------------------------------------------------------------------------
# 2. Passwordless Email Verification Fallback Tests
# ---------------------------------------------------------------------------

def test_passwordless_email_fallback_magic_link_and_otp_security(monkeypatch):
    uid = uuid.uuid4().hex[:8]
    adm, _ = _create_user_and_token(f"padm_{uid}@u.edu")
    inst = _create_institution(name=f"PUni {uid}", code=f"PU{uid[:5]}", admin_user_id=adm.id)
    approved_email = f"pstudent_{uid}@gmail.com"
    unknown_email = f"unknown_{uid}@gmail.com"

    with SessionLocal() as db:
        db.add(InstitutionApprovedEmail(institution_id=inst.id, email=approved_email, approved_role="student", status="approved"))
        db.commit()

    sent = []
    monkeypatch.setattr(auth_router, "verification_delivery_available", lambda: True)
    monkeypatch.setattr(
        auth_router,
        "send_passwordless_login_email",
        lambda addr, tok, otp, expires_minutes=10: sent.append((addr, tok, otp)),
    )

    # Generic response prevents enumeration & sends no token in body
    r_unknown = client.post("/api/v1/auth/passwordless/request", json={"email": unknown_email})
    r_approved = client.post("/api/v1/auth/passwordless/request", json={"email": approved_email})
    assert r_unknown.status_code == 200
    assert r_approved.status_code == 200
    assert r_unknown.json() == r_approved.json()
    assert len(sent) == 1
    raw_token, raw_otp = sent[0][1], sent[0][2]
    assert raw_token not in r_approved.text and raw_otp not in r_approved.text

    # Resend cooldown enforced uniformly (both approved & unknown return 429)
    assert client.post("/api/v1/auth/passwordless/request", json={"email": approved_email}).status_code == 429
    assert client.post("/api/v1/auth/passwordless/request", json={"email": unknown_email}).status_code == 429

    # DB stores only hashes, never raw token/OTP
    with SessionLocal() as db:
        ch = db.query(PasswordlessAuthChallenge).filter_by(email=approved_email).one()
        assert ch.token_hash != raw_token
        assert ch.otp_hash != raw_otp

    # Verify via magic link succeeds & issues JWT
    r_ver = client.post("/api/v1/auth/passwordless/verify", json={"token": raw_token})
    assert r_ver.status_code == 200, r_ver.text
    assert r_ver.json()["data"]["token"]
    assert r_ver.json()["data"]["institution_role"] == "student"

    # Reused magic link & OTP from same challenge rejected
    assert client.post("/api/v1/auth/passwordless/verify", json={"token": raw_token}).status_code == 400
    assert client.post("/api/v1/auth/passwordless/verify", json={"email": approved_email, "otp": raw_otp}).status_code == 401


def test_passwordless_otp_attempt_limit_expiry_and_rate_limit(monkeypatch):
    uid = uuid.uuid4().hex[:8]
    adm, _ = _create_user_and_token(f"padm2_{uid}@u.edu")
    inst = _create_institution(name=f"PUni2 {uid}", code=f"PU2{uid[:4]}", admin_user_id=adm.id)
    email = f"otpuser_{uid}@outlook.com"
    with SessionLocal() as db:
        db.add(InstitutionApprovedEmail(institution_id=inst.id, email=email, approved_role="student", status="approved"))
        db.commit()

    sent = []
    monkeypatch.setattr(auth_router, "verification_delivery_available", lambda: True)
    monkeypatch.setattr(
        auth_router,
        "send_passwordless_login_email",
        lambda addr, tok, otp, expires_minutes=10: sent.append((addr, tok, otp)),
    )

    assert client.post("/api/v1/auth/passwordless/request", json={"email": email}).status_code == 200
    real_otp = sent[0][2]

    # 5 failed OTP attempts lock/invalidate the challenge
    for i in range(4):
        bad = client.post("/api/v1/auth/passwordless/verify", json={"email": email, "otp": "000000"})
        assert bad.status_code == 401
    fifth = client.post("/api/v1/auth/passwordless/verify", json={"email": email, "otp": "000000"})
    assert fifth.status_code == 429
    # Real OTP no longer works after lockout
    assert client.post("/api/v1/auth/passwordless/verify", json={"email": email, "otp": real_otp}).status_code == 401

    # Expired challenge rejected
    clear_resend_cooldowns_for_tests()
    assert client.post("/api/v1/auth/passwordless/request", json={"email": email}).status_code == 200
    new_otp = sent[1][2]
    with SessionLocal() as db:
        ch = db.query(PasswordlessAuthChallenge).filter_by(email=email).order_by(PasswordlessAuthChallenge.id.desc()).first()
        ch.expires_at = datetime.now(dt_timezone.utc) - timedelta(minutes=1)
        db.commit()
    assert client.post("/api/v1/auth/passwordless/verify", json={"email": email, "otp": new_otp}).status_code == 400


# ---------------------------------------------------------------------------
# 3. Bulk CSV Import Tests
# ---------------------------------------------------------------------------

def test_csv_bulk_import_validation_rollback_and_idempotency():
    uid = uuid.uuid4().hex[:8]
    adm, adm_tok = _create_user_and_token(f"csvadm_{uid}@college.edu")
    inst = _create_institution(
        name=f"CSV Uni {uid}",
        code=f"CSV{uid[:5].upper()}",
        email_domain="college.edu",
        policy="approved_emails",
        admin_user_id=adm.id,
    )
    inst_other = _create_institution(name=f"Other {uid}", code=f"OTH{uid[:5].upper()}")
    headers = {"Authorization": f"Bearer {adm_tok}"}

    # 1. Template download
    tpl = client.get(f"/api/v1/institutions/{inst.id}/approved-emails/csv-template", headers=headers)
    assert tpl.status_code == 200
    assert "email,student_number,program,year_of_study" in tpl.text

    # 2. Malformed CSV (missing email column & binary null byte)
    assert client.post(
        f"/api/v1/institutions/{inst.id}/approved-emails/csv-preview",
        headers=headers,
        files={"file": ("bad.csv", b"name,program\nAlice,CS\n", "text/csv")},
    ).status_code == 400
    assert client.post(
        f"/api/v1/institutions/{inst.id}/approved-emails/csv-preview",
        headers=headers,
        files={"file": ("bin.csv", b"email\x00\n", "text/csv")},
    ).status_code == 400

    # 3. Partial failure rollback: 1 valid + 1 invalid email + 1 unsupported role + 1 cross-inst + 1 duplicate
    mixed_csv = (
        "email,student_number,program,year_of_study,role,institution_id\n"
        f"good1_{uid}@gmail.com,S100,CS,1,student,{inst.id}\n"
        f"good1_{uid}@gmail.com,S100,CS,1,student,{inst.id}\n"
        "not-an-email,S101,CS,1,student,\n"
        f"hacker_{uid}@gmail.com,S102,CS,1,super_admin,{inst.id}\n"
        f"cross_{uid}@gmail.com,S103,CS,1,student,{inst_other.id}\n"
    ).encode("utf-8")

    prev = client.post(
        f"/api/v1/institutions/{inst.id}/approved-emails/csv-preview",
        headers=headers,
        files={"file": ("mixed.csv", mixed_csv, "text/csv")},
    )
    assert prev.status_code == 200, prev.text
    pd = prev.json()["data"]
    assert pd["valid_count"] == 1
    assert pd["duplicate_count"] == 1
    assert pd["invalid_count"] == 3
    assert pd["can_import"] is False

    # Commit with invalid rows must reject 422 and rollback ALL rows (even good1)
    imp_fail = client.post(
        f"/api/v1/institutions/{inst.id}/approved-emails/csv-import",
        headers=headers,
        files={"file": ("mixed.csv", mixed_csv, "text/csv")},
    )
    assert imp_fail.status_code == 422
    with SessionLocal() as db:
        assert db.query(InstitutionApprovedEmail).filter_by(institution_id=inst.id).count() == 0

    # 4. Valid CSV import + idempotent repeated import
    good_csv = (
        "email,student_number,program,year_of_study\n"
        f"s1_{uid}@gmail.com,SN101,Computer Science,1\n"
        f"s2_{uid}@college.edu,SN102,Mathematics,2\n"
    ).encode("utf-8")
    imp_ok = client.post(
        f"/api/v1/institutions/{inst.id}/approved-emails/csv-import",
        headers=headers,
        files={"file": ("good.csv", good_csv, "text/csv")},
    )
    assert imp_ok.status_code == 200, imp_ok.text
    assert imp_ok.json()["data"]["imported_count"] == 2
    assert imp_ok.json()["data"]["skipped_existing_count"] == 0

    imp_repeat = client.post(
        f"/api/v1/institutions/{inst.id}/approved-emails/csv-import",
        headers=headers,
        files={"file": ("good.csv", good_csv, "text/csv")},
    )
    assert imp_repeat.status_code == 200
    assert imp_repeat.json()["data"]["imported_count"] == 0
    assert imp_repeat.json()["data"]["skipped_existing_count"] == 2

    # 5. Oversized CSV (> 2000 rows) rejected
    big_csv = "email\n" + "\n".join(f"bulk_{i}_{uid}@gmail.com" for i in range(2005))
    assert client.post(
        f"/api/v1/institutions/{inst.id}/approved-emails/csv-preview",
        headers=headers,
        files={"file": ("big.csv", big_csv.encode("utf-8"), "text/csv")},
    ).status_code == 400


# ---------------------------------------------------------------------------
# 4. Admin-Controlled Email Changes & Multi-Institution Approval Tests
# ---------------------------------------------------------------------------

def test_email_change_workflow_security_and_session_revocation(monkeypatch):
    uid = uuid.uuid4().hex[:8]
    adm, adm_tok = _create_user_and_token(f"ecadm_{uid}@college.edu")
    other_adm, other_adm_tok = _create_user_and_token(f"otheradm_{uid}@other.edu")
    inst = _create_institution(name=f"EC Uni {uid}", code=f"EC{uid[:5].upper()}", email_domain="college.edu", admin_user_id=adm.id)
    other_inst = _create_institution(name=f"OtherEC {uid}", code=f"OEC{uid[:4].upper()}", admin_user_id=other_adm.id)

    old_email = f"oldstudent_{uid}@gmail.com"
    new_email = f"newstudent_{uid}@college.edu"
    stu, stu_tok = _create_user_and_token(old_email, google_id=f"gsub_ec_{uid}")
    stu_headers = {"Authorization": f"Bearer {stu_tok}"}
    adm_headers = {"Authorization": f"Bearer {adm_tok}"}
    other_adm_headers = {"Authorization": f"Bearer {other_adm_tok}"}

    with SessionLocal() as db:
        db.add(InstitutionMembership(institution_id=inst.id, user_id=stu.id, role="student", status="active"))
        db.add(InstitutionApprovedEmail(institution_id=inst.id, email=old_email, approved_role="student", status="active", activated_user_id=stu.id))
        db.add(TimeBlock(user_id=stu.id, type="shift", title="Part-time job", day_of_week=1, start_time=datetime.strptime("14:00", "%H:%M").time(), end_time=datetime.strptime("18:00", "%H:%M").time(), duration_minutes=240))
        db.commit()

    # Student cannot directly modify email via PATCH /auth/me
    client.patch("/api/v1/auth/me", headers=stu_headers, json={"email": new_email, "display_name": "Updated Name"})
    assert client.get("/api/v1/auth/me", headers=stu_headers).json()["data"]["email"] == old_email

    sent = []
    monkeypatch.setattr(auth_router, "verification_delivery_available", lambda: True)
    monkeypatch.setattr(
        auth_router,
        "send_email_change_verification_email",
        lambda addr, tok, otp, expires_minutes=15: sent.append((addr, tok, otp)),
    )

    # Submit request
    r_req = client.post(
        "/api/v1/auth/email-change-requests",
        headers=stu_headers,
        json={"proposed_email": new_email, "reason": "Official address issued"},
    )
    assert r_req.status_code == 201, r_req.text
    req_id = r_req.json()["data"]["id"]
    assert r_req.json()["data"]["status"] == "pending_verification"
    assert client.get("/api/v1/auth/me", headers=stu_headers).json()["data"]["email"] == old_email

    # Admin cannot approve before student verifies new email
    r_premature = client.post(
        f"/api/v1/institutions/{inst.id}/email-change-requests/{req_id}/decision",
        headers=adm_headers,
        json={"decision": "approve"},
    )
    assert r_premature.status_code == 400
    assert r_premature.json()["error"]["code"] == "new_email_unverified"

    # Student verifies new email via OTP
    otp = sent[0][2]
    r_ver = client.post(
        "/api/v1/auth/email-change-requests/verify",
        headers=stu_headers,
        json={"request_id": req_id, "otp": otp},
    )
    assert r_ver.status_code == 200
    assert r_ver.json()["data"]["new_email_verified"] is True
    assert r_ver.json()["data"]["status"] == "pending_approval"
    assert client.get("/api/v1/auth/me", headers=stu_headers).json()["data"]["email"] == old_email

    # Student cannot approve their own request; wrong institution admin cannot approve
    assert client.post(
        f"/api/v1/institutions/{inst.id}/email-change-requests/{req_id}/decision",
        headers=stu_headers,
        json={"decision": "approve"},
    ).status_code == 403
    assert client.post(
        f"/api/v1/institutions/{other_inst.id}/email-change-requests/{req_id}/decision",
        headers=other_adm_headers,
        json={"decision": "approve"},
    ).status_code == 404

    # Authorized admin approves
    r_app = client.post(
        f"/api/v1/institutions/{inst.id}/email-change-requests/{req_id}/decision",
        headers=adm_headers,
        json={"decision": "approve", "reason": "Verified university ID"},
    )
    assert r_app.status_code == 200, r_app.text
    assert r_app.json()["data"]["request_status"] == "approved"

    # Old JWT must be revoked via session_version increment!
    assert client.get("/api/v1/auth/me", headers=stu_headers).status_code == 401

    # Verify DB invariants: User.id preserved, email updated, google_id preserved, TimeBlock preserved, audit + notification created
    with SessionLocal() as db:
        updated_user = db.get(User, stu.id)
        assert updated_user.email == new_email
        assert updated_user.google_id == f"gsub_ec_{uid}"
        assert db.query(TimeBlock).filter_by(user_id=stu.id).count() == 1
        assert db.query(InstitutionApprovedEmail).filter_by(institution_id=inst.id, email=new_email).first() is not None
        assert db.query(NotificationLog).filter_by(user_id=stu.id, type="EMAIL_CHANGE_APPROVED").first() is not None
        assert db.query(AuditLog).filter_by(user_id=adm.id, action="EMAIL_CHANGE_APPROVED").first() is not None


def test_email_change_multi_institution_and_rejection(monkeypatch):
    uid = uuid.uuid4().hex[:8]
    adm1, adm1_tok = _create_user_and_token(f"ma1_{uid}@u1.edu")
    adm2, adm2_tok = _create_user_and_token(f"ma2_{uid}@u2.edu")
    inst1 = _create_institution(name=f"MInst1 {uid}", code=f"MI1_{uid[:4]}", admin_user_id=adm1.id)
    inst2 = _create_institution(name=f"MInst2 {uid}", code=f"MI2_{uid[:4]}", admin_user_id=adm2.id)

    old_email = f"mstudent_{uid}@gmail.com"
    new_email = f"mstudent_new_{uid}@gmail.com"
    stu, stu_tok = _create_user_and_token(old_email)
    with SessionLocal() as db:
        db.add_all([
            InstitutionMembership(institution_id=inst1.id, user_id=stu.id, role="student", status="active"),
            InstitutionMembership(institution_id=inst2.id, user_id=stu.id, role="student", status="active"),
        ])
        db.commit()

    sent = []
    monkeypatch.setattr(auth_router, "verification_delivery_available", lambda: True)
    monkeypatch.setattr(
        auth_router,
        "send_email_change_verification_email",
        lambda addr, tok, otp, expires_minutes=15: sent.append((addr, tok, otp)),
    )

    stu_h = {"Authorization": f"Bearer {stu_tok}"}
    req_id = client.post(
        "/api/v1/auth/email-change-requests",
        headers=stu_h,
        json={"proposed_email": new_email},
    ).json()["data"]["id"]
    client.post(
        "/api/v1/auth/email-change-requests/verify",
        headers=stu_h,
        json={"request_id": req_id, "otp": sent[0][2]},
    )

    # Admin 1 approves -> User.email MUST NOT change until Admin 2 also approves!
    r1 = client.post(
        f"/api/v1/institutions/{inst1.id}/email-change-requests/{req_id}/decision",
        headers={"Authorization": f"Bearer {adm1_tok}"},
        json={"decision": "approve"},
    )
    assert r1.status_code == 200
    assert r1.json()["data"]["request_status"] == "pending_approval"
    assert r1.json()["data"]["approved_institutions_count"] == 1
    assert r1.json()["data"]["total_institutions_required"] == 2
    assert client.get("/api/v1/auth/me", headers=stu_h).json()["data"]["email"] == old_email

    # Admin 2 rejects -> whole request becomes rejected and email stays old_email
    r2 = client.post(
        f"/api/v1/institutions/{inst2.id}/email-change-requests/{req_id}/decision",
        headers={"Authorization": f"Bearer {adm2_tok}"},
        json={"decision": "reject", "reason": "Student ID mismatch"},
    )
    assert r2.status_code == 200
    assert r2.json()["data"]["request_status"] == "rejected"
    assert client.get("/api/v1/auth/me", headers=stu_h).json()["data"]["email"] == old_email


def test_request_access_workflow():
    uid = uuid.uuid4().hex[:8]
    adm, adm_tok = _create_user_and_token(f"ra_adm_{uid}@u.edu")
    inst = _create_institution(name=f"RA Uni {uid}", code=f"RA{uid[:5].upper()}", admin_user_id=adm.id)
    req_email = f"applicant_{uid}@gmail.com"

    r_sub = client.post(
        "/api/v1/auth/request-access",
        json={"institution_id": inst.id, "email": req_email, "full_name": "Applicant", "student_number": f"APP{uid}"},
    )
    assert r_sub.status_code == 200

    adm_h = {"Authorization": f"Bearer {adm_tok}"}
    reqs = client.get(f"/api/v1/institutions/{inst.id}/access-requests?status=pending", headers=adm_h).json()["data"]
    match = next(x for x in reqs if x["email"] == req_email)

    r_dec = client.post(
        f"/api/v1/institutions/{inst.id}/access-requests/{match['id']}/decision",
        headers=adm_h,
        json={"decision": "approve", "reason": "Confirmed enrollment"},
    )
    assert r_dec.status_code == 200
    assert r_dec.json()["data"]["status"] == "approved"

    # Now Google login succeeds!
    r_login = client.post(
        "/api/v1/auth/oauth/google",
        json={"id_token": f"mock_google_:ra_{uid}:{req_email}:Applicant:pic", "institution_id": inst.id},
    )
    assert r_login.status_code == 200
    assert r_login.json()["data"]["institution_role"] == "student"


def test_rbac_revocation_rate_limit_and_duplicate_email_change(monkeypatch):
    uid = uuid.uuid4().hex[:8]
    adm, adm_tok = _create_user_and_token(f"rbac_adm_{uid}@u.edu")
    inst = _create_institution(name=f"RBAC Uni {uid}", code=f"RB{uid[:5].upper()}", admin_user_id=adm.id)
    adm_h = {"Authorization": f"Bearer {adm_tok}"}

    stu_email = f"rbac_stu_{uid}@gmail.com"
    taken_email = f"taken_{uid}@gmail.com"
    _create_user_and_token(taken_email)
    stu, stu_tok = _create_user_and_token(stu_email, password="Password123!")
    stu_h = {"Authorization": f"Bearer {stu_tok}"}

    with SessionLocal() as db:
        db.add(InstitutionMembership(institution_id=inst.id, user_id=stu.id, role="student", status="active"))
        db.add(InstitutionApprovedEmail(institution_id=inst.id, email=stu_email, approved_role="student", status="active", activated_user_id=stu.id))
        db.commit()

    # Non-admin student cannot read/modify approved roster, import CSV, or decide email changes
    assert client.get(f"/api/v1/institutions/{inst.id}/approved-emails", headers=stu_h).status_code == 403
    assert client.post(f"/api/v1/institutions/{inst.id}/approved-emails", headers=stu_h, json={"email": f"x_{uid}@gmail.com"}).status_code == 403
    assert client.post(f"/api/v1/institutions/{inst.id}/approved-emails/csv-import-rows", headers=stu_h, json={"rows": [{"email": f"x_{uid}@gmail.com"}]}).status_code == 403
    assert client.get(f"/api/v1/institutions/{inst.id}/email-change-requests", headers=stu_h).status_code == 403

    # Link Google via password confirmation
    g_tok = f"mock_google_:linkpw_{uid}:{stu_email}:Stu:pic"
    assert client.post("/api/v1/auth/oauth/google/link-confirm", json={"id_token": g_tok, "password": "WrongPassword!"}).status_code == 401
    r_link_ok = client.post("/api/v1/auth/oauth/google/link-confirm", json={"id_token": g_tok, "password": "Password123!"})
    assert r_link_ok.status_code == 200
    assert r_link_ok.json()["data"]["user_id"] == stu.id

    # Revoking approved email disables student membership and blocks Google + passwordless login
    rec = client.get(f"/api/v1/institutions/{inst.id}/approved-emails", headers=adm_h).json()["data"][0]
    assert client.patch(
        f"/api/v1/institutions/{inst.id}/approved-emails/{rec['id']}",
        headers=adm_h,
        json={"status": "revoked"},
    ).status_code == 200
    assert client.post("/api/v1/auth/oauth/google", json={"id_token": g_tok, "institution_id": inst.id}).status_code == 403

    # Duplicate email rejection on email-change request
    assert client.post(
        "/api/v1/auth/email-change-requests",
        headers=stu_h,
        json={"proposed_email": taken_email},
    ).status_code == 409

    # Rate limit enforcement on passwordless request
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
            return [0, 10, len(entries)]

    from app.services import rate_limiter
    fake_redis = FakeRedis()
    monkeypatch.setattr(auth_router, "verification_delivery_available", lambda: True)
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(rate_limiter, "get_redis_client", lambda: fake_redis)
    try:
        statuses = [
            client.post(
                "/api/v1/auth/passwordless/request",
                headers={"x-test-rate-limit": "true"},
                json={"email": f"rl_{i}_{uid}@gmail.com"},
            ).status_code
            for i in range(6)
        ]
        assert statuses[:5] == [200, 200, 200, 200, 200]
        assert statuses[5] == 429
    finally:
        monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)

