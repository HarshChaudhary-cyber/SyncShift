# SyncShift Security Findings & Architecture Review Report

> **Scope disclaimer:** This report summarizes a focused static source review and automated security test suite execution completed on the SyncShift codebase. It is **not** an independent third-party penetration test or formal security certification.

---

## Summary of Reviewed Security Domains

| Domain | Verified Controls | Status |
| :--- | :--- | :--- |
| Google OAuth | JWKS/tokeninfo validation of signature, `iss`, `aud`, `exp`, `email_verified`, `sub`, `hd`; runtime test-token gate (`_allow_test_oauth_tokens() == False`) | Implemented & mock-tested |
| Microsoft Entra OAuth | ID-token signature, `aud`, `iss`, and `nonce` check in `oauth_service.py` | Implemented & mock-tested |
| Passwordless Email Login | Cryptographic tokens, SHA-256 domain-separated token hashes, keyed HMAC-SHA256 OTP hashes, 10m expiry, 5-attempt lockout, 60s cooldown, generic roster responses | Implemented & mock-tested |
| Institution Access & CSV | Admin-approved `InstitutionApprovedEmail` records, Option A vs Option B exact domain checks, transactional CSV import bound to `admin`'s `institution_id`, hardcoded `approved_role="student"` | Implemented & tested |
| Email Changes | New address verified via OTP/link first, admin-only & cross-institution approval, no self-approval, stable `user.id`, `session_version` revocation, audit log | Implemented & tested |
| JWT & Sessions | HS256 signed JWTs with `ACCESS_TOKEN_EXPIRE_MINUTES`, `session_version` enforcement on password change/reset & email approval | Implemented & tested |
| RBAC & Tenant Isolation | Dependency-enforced role hierarchy (`student`, `professor`, `admin`, `super_admin`) and `institution_id` scoping; cross-tenant IDOR blocked | Implemented & tested |
| File Uploads | Allowlisted extensions, traversal char (`..`, `/`, `\`) rejection, size caps (20 MB file / 2 MB CSV), dangerous extension blocking | Implemented & tested |
| SQL Injection / XSS | Parameterized SQLAlchemy ORM / `:bind` queries (`0` dynamic f-string SQL calls); React escaping (`0` `dangerouslySetInnerHTML` usages); `X-Content-Type-Options`, `X-Frame-Options: DENY` headers | Implemented & verified |
| Rate Limiting & CORS | Redis sliding-window Lua script with fail-closed `SENSITIVE_SCOPES`; strict exact-origin CORS matching | Implemented & tested |
| AI Assistant Data Access | Deterministic tool execution bound to authenticated `CurrentUser` rather than LLM-supplied user/tenant IDs; prompt injection guardrails & sanitized error strings | Implemented & mock-tested |

---

## Findings Register

### SF-01 — Client JWT Storage in `localStorage` vs `HttpOnly` Cookies
- **Severity:** Medium
- **Affected Component:** `app/context/AuthContext.tsx`, `app/lib/api.ts`, `backend/app/dependencies.py`
- **Detail / Reproduction:** Access tokens (`token`) are stored in browser `localStorage` and attached via `Authorization: Bearer` headers. While this prevents traditional cookie CSRF attacks, any future XSS vulnerability or untrusted third-party browser extension/script could read `localStorage`.
- **Current Mitigation:** React JSX automatic escaping (`0` `dangerouslySetInnerHTML` occurrences) and response headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`).
- **Recommendation:** Add a strict `Content-Security-Policy` (CSP) header at the edge proxy / Next.js middleware and evaluate migrating session transport to `HttpOnly; Secure; SameSite=Lax` cookies with double-submit CSRF tokens before institutional rollout.

### SF-02 — Unconfigured OAuth / SMTP / AI Credentials in Development Environments
- **Severity:** Medium (Operational)
- **Affected Component:** `backend/app/config.py`, `oauth_service.py`, `email_verification.py`, `gemini_timetable.py`
- **Detail / Reproduction:** Without `GOOGLE_CLIENT_ID`, `SMTP_*`, or `GEMINI_API_KEY`, endpoints return HTTP `503`/`500` configuration errors safely, but live end-to-end provider flows (Google token issuance, Microsoft nonce flow, real SMTP delivery, live Gemini calls) cannot be exercised.
- **Current Mitigation:** Endpoints fail closed with clear HTTP errors without issuing JWTs or logging raw tokens.
- **Recommendation:** Execute the full live staging test plan in [production-readiness-checklist.md](production-readiness-checklist.md) with real staging credentials before pilot use.

### SF-03 — SQLite vs PostgreSQL Metadata Drift (`alembic check`)
- **Severity:** Low / Medium (Pre-Production)
- **Affected Component:** `backend/alembic/versions/0001..0026`, `backend/app/models/`
- **Detail / Reproduction:** Running `alembic check` on SQLite surfaces historical type (`BIGINT` vs `BigInteger`), legacy index naming (`idx_*` vs `ix_*`), `passwordless_auth_challenges.token_hash` unique-index metadata vs unique column constraint, and historical FK `ondelete` metadata differences.
- **Current Mitigation:** Runtime schema integrity works in SQLite and is gated in CI (`verify_migrations.py` on both SQLite and PostgreSQL 16).
- **Recommendation:** Author and review a non-destructive PostgreSQL schema parity migration and verify on a staging snapshot before production launch.

### SF-04 — Production API Documentation & `/health` Exposure (Fixed in Branch)
- **Severity:** Low
- **Affected Component:** `backend/app/main.py`
- **Detail:** Swagger (`/docs`), ReDoc (`/redoc`), and OpenAPI schema were previously enabled even when `ENV=production`, and containers lacked a minimal `/health` liveness endpoint.
- **Fix Applied:** Disabled `/docs`, `/redoc`, and `/openapi.json` automatically when `ENV=production` and added `GET /health` and `GET /api/v1/health` returning only `{"status": "ok"}`.

### SF-05 — Third-Party `authlib.jose` Deprecation Warning
- **Severity:** Informational
- **Affected Component:** `backend/app/services/oauth_service.py`
- **Detail:** `authlib.jose` emits a deprecation notice recommending migration to `joserfc` before Authlib 2.0.
- **Recommendation:** Plan an isolated migration from `authlib.jose` to `joserfc` alongside dependency pinning (`pip-audit` / lockfile) prior to production release.
