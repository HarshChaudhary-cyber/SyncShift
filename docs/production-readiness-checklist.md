# SyncShift Production-Readiness Checklist & Real-Provider Test Plan

> **Current Stage:** SyncShift is an **evaluation and development project**. Automated tests validate logic with SQLite/test fixtures and mocked external providers, which **does not** substitute for staging infrastructure testing, institutional security review, or production sign-off.

---

## Part 1: Real-Provider Integration Test Plan

Use this plan once real developer/institution credentials are provisioned in an isolated staging environment (`ENV=staging` or `ENV=production` with HTTPS). Never store real secrets in Git.

### 1. Google OAuth (`Continue with Google`)
- **Automated coverage (already passing with mocked identities):** Token rejection for missing/invalid tokens, wrong `aud`/`iss`, `email_verified=false`, unapproved student denial (`403`), non-auto-linking (`409`), Option A/B domain policies, `hd` mismatch rejection, deleted/disabled user blocks, and explicit authenticated linking.
- **Required real-provider staging checks (`GOOGLE_CLIENT_ID`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`):**
  1. Register authorized JavaScript origin (e.g., `https://syncshift.example.edu`) in Google Cloud Console.
  2. Test `Continue with Google` on `/login` with an **approved personal Gmail** under Option A (`approved_emails`) -> verify student portal loads and `User.google_id` stores the Google `sub`.
  3. Test `Continue with Google` with an **unapproved Gmail** -> verify `403 institution_approval_required`, no JWT issued, and redirect/action to `/request-access`.
  4. Test with a Google Workspace account under Option B (`institutional_domain_only`) -> verify matching `hd` + approved record succeeds while personal Gmail or external Workspace domains fail closed.
  5. Test explicit account linking from **Settings -> Security** (`LinkGoogleButton`).

### 2. Microsoft Entra Authentication
- **Automated coverage (already passing with mocked tokens):** Missing config `503`, `oid`/`sub` extraction, `nonce` check, issuer & audience verification.
- **Required real-provider staging checks (`MICROSOFT_CLIENT_ID`, `NEXT_PUBLIC_MICROSOFT_CLIENT_ID`, `MICROSOFT_TENANT_ID`):**
  1. Register `https://syncshift.example.edu/auth/microsoft/callback` in Microsoft Entra ID token settings.
  2. Sign in via Microsoft from `/login` and verify `/auth/microsoft/callback` completes token exchange, nonce verification, and role routing.

### 3. SMTP Email Delivery (Passwordless OTP, Magic Links, Email Changes & Password Reset)
- **Automated coverage (already passing with mocked `_send_smtp_email`):** Missing SMTP config fail-closed `503`, token hashing, 10-minute expiry, 5-attempt OTP lockout, 60-second cooldown, single-use replay rejection, email-change OTP verification, and decision notifications.
- **Required real-provider staging checks (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EMAIL_VERIFICATION_PUBLIC_URL`, `PASSWORD_RESET_PUBLIC_URL`):**
  1. Request passwordless sign-in on `/login` -> confirm actual inbox delivery of both the 6-digit OTP and the one-time magic link pointing to your trusted HTTPS origin.
  2. Complete sign-in via magic link AND separately via 6-digit OTP; confirm SPF/DKIM/DMARC alignment avoids spam folders.
  3. Submit an email change in `/settings` -> confirm verification email reaches the proposed address, verify OTP, approve as institution admin, and confirm decision notifications reach both old and new addresses.
  4. Trigger `/forgot-password` for an eligible legacy staff/demo account and verify reset delivery.

### 4. Google Gemini API (`google-genai` SDK)
- **Automated coverage (already passing with mocked `google.genai.Client`):** Missing `GEMINI_API_KEY` (`500 service_not_configured` for timetable import, sanitized message for assistant), `429` quota sanitization, readable error fallback, tool-calling roundtrip (`SYNCSHIFT_TOOLS_SCHEMA`), and timetable JSON validation.
- **Required real-provider staging checks (`GEMINI_API_KEY`, `GEMINI_MODEL`):**
  1. Upload a sample PDF and PNG schedule to `POST /api/v1/import/file` and verify structured preview extraction without schema/parse errors.
  2. Send a read query and a schedule-change confirmation in Ask SyncShift Assistant (`/student/assistant`) and verify end-to-end tool calls and latency.

### 5. VAPID Web Push Notifications
- **Automated coverage:** Notification persistence, differential timetable publish alerts, and preference gating.
- **Required real-provider staging checks (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`):**
  1. Generate VAPID keypair and subscribe in browser notification settings over HTTPS (Service Worker requires HTTPS outside `localhost`).
  2. Publish a timetable change (`timetables` draft -> publish) and verify browser push notification arrival on desktop and mobile.

---

## Part 2: Production-Readiness Checklist (15 Controls)

SyncShift must not be used in production until all items below are implemented and signed off:

1. **PostgreSQL Deployment:** Provision managed PostgreSQL (disable SQLite in production), set `DATABASE_URL=postgresql://...`, configure connection pooling/SSL (`sslmode=require`), and run full integration + concurrency tests against PostgreSQL rather than SQLite.
2. **Database Backup & Restore:** Configure automated point-in-time recovery (PITR) + encrypted daily snapshots, and perform a documented restore drill into a clean staging instance before go-live.
3. **Redis Configuration:** Deploy authenticated Redis (`requirepass`, TLS if cross-host), set `RATE_LIMIT_ENABLED=true`, verify `REDIS_URL`, and verify sensitive-scope fail-closed behavior (`SENSITIVE_SCOPES` in `rate_limiter.py`).
4. **Secure Secrets Management:** Store `JWT_SECRET`, `SECRET_KEY` (>= 32 random chars, unique from dev fallback), `SMTP_PASS`, `GEMINI_API_KEY`, and `VAPID_PRIVATE_KEY` in a cloud secrets manager rather than plaintext `.env` files on developer workstations.
5. **HTTPS & Domain Configuration:** Terminate TLS (HTTPS + HSTS) at the reverse proxy/load balancer, restrict `ALLOWED_ORIGINS` strictly to production frontend HTTPS origins, and tighten `TRUSTED_PROXIES` to actual load balancer IPs/CIDRs.
6. **OAuth Production Redirect URLs:** Update Google Cloud Authorized JavaScript Origins and Microsoft Entra Redirect URIs (`https://<domain>/auth/microsoft/callback`) and remove `localhost` entries from production OAuth clients.
7. **SMTP Production Configuration:** Provision dedicated transactional SMTP (SES, Postmark, SendGrid, or institutional relay) with verified sender domain, SPF/DKIM/DMARC, bounce handling, and rate quotas.
8. **Monitoring & Structured Logging:** Centralize FastAPI/Uvicorn/Next.js/Redis/PostgreSQL logs (JSON structured format), ensuring raw OTPs, magic-link tokens, passwords, and JWTs are scrubbed and never logged, with health & latency alerts.
9. **Error Reporting:** Integrate an error tracker (e.g., Sentry) with PII scrubbing enabled so unhandled `500` errors are captured without leaking student schedule payloads or auth headers.
10. **Rate Limiting & Abuse Protection:** Keep Redis rate limiting active across all auth endpoints, evaluate enabling Cloudflare Turnstile (`CAPTCHA_ENFORCE=true`) on public login/request-access/registration endpoints, and add WAF/edge throttling.
11. **Database Migration Procedure:** Run `alembic upgrade head` once as a pre-deploy job (never concurrently across scaled web replicas, unlike single-container local `entrypoint.sh`). Reconcile remaining historical `alembic check` differences (`BIGINT`/index naming/FK `ondelete` metadata vs `0001`–`0026`) in a reviewed PostgreSQL migration before launch.
12. **Independent Security Review:** Conduct an independent penetration test / security audit covering IDOR, multi-tenant isolation, OAuth account linking, CSV upload safety, rate-limit bypass, and session revocation.
13. **Privacy & Data-Retention Policies:** Publish institutional privacy notices (especially covering AI assistant/timetable uploads to Google Gemini), define retention schedules for `audit_logs`, `ai_import_logs`, and expired challenges, and verify `/api/v1/privacy/export` & account deletion workflows under institutional compliance rules (FERPA/GDPR as applicable).
14. **Institutional Onboarding Governance:** Define super-admin bootstrap (`bootstrap_super_admin.py`) and account recovery (`setup_account_password.py`) operator runbooks, including identity-verification SOPs before approving email changes or manual password resets.
15. **Disaster Recovery:** Document RTO/RPO targets, rollback steps (application version + snapshot restore rather than destructive migration downgrades), secret rotation runbooks, and on-call escalation contacts.

---

## Part 3: Reference Infrastructure, Backup & Rollback Procedures

A reference production-like topology is provided in [compose.production.example.yaml](../compose.production.example.yaml) (keeping [compose.yaml](../compose.yaml) intact for local evaluation):

### Backup & Restore (PostgreSQL)
```bash
# Logical backup (compress & encrypt before off-host storage)
docker compose -f compose.production.example.yaml exec -T postgres \
  pg_dump -U syncshift -d syncshift --format=custom > syncshift_$(date +%Y%m%d_%H%M%S).dump

# Restore to a clean target database after verification
docker compose -f compose.production.example.yaml exec -T postgres \
  pg_restore -U syncshift -d syncshift --clean --if-exists < syncshift_YYYYMMDD_HHMMSS.dump
```

### Deployment & Rollback Order
1. Take a verified PostgreSQL snapshot/dump before deploying.
2. Run pre-deploy migrations as an isolated single task:
   `docker compose -f compose.production.example.yaml run --rm db-migrate`
3. Roll updated `backend` and `frontend` containers behind HTTPS proxy, verifying `GET /health` returns `200 {"status": "ok"}`.
4. To roll back a release that introduced schema changes, restore the pre-deploy database backup alongside redeploying the previous image tags rather than running unverified `alembic downgrade` steps against live data.
