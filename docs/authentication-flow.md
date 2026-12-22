# SyncShift Authentication, Approved Student Registration & Email Change Architecture

SyncShift enforces **institution-approved, passwordless student authentication** while remaining backward-compatible with legacy password-based staff, professor, administrator, and demo accounts.

---

## 1. Login Methods

1. **Primary Method — Continue with Google (`/login`)**
   - Uses Google OAuth (`@react-oauth/google` on the frontend, verified server-side in `backend/app/services/oauth_service.py`).
   - Backend validates signature (Google JWKS or tokeninfo/userinfo fallback), issuer (`accounts.google.com` / `https://accounts.google.com`), configured `GOOGLE_CLIENT_ID` audience, expiration, `email_verified`, and stable Google `sub`.
   - When an institution enables **Official Institutional Email Only** (`institutional_domain_only`), any Google Workspace hosted-domain (`hd`) claim is also validated against the institution's `email_domain`.

2. **Alternative Fallback — Sign in with Email Verification (`/api/v1/auth/passwordless/request` & `/verify`)**
   - Supports personal providers (Gmail, Outlook, etc.) and institutional email addresses when permitted by the institution's policy.
   - Issues a cryptographically random single-use **magic link** (`{PUBLIC_ORIGIN}/login?magic_token=...`) and a **6-digit verification code (OTP)** in the same email.
   - Security controls:
     - 10-minute expiration, single-use atomic consumption (`consumed_at`), prior challenge invalidation on re-issue.
     - Only SHA-256 domain-separated token hashes and keyed HMAC-SHA256 OTP hashes are stored in `passwordless_auth_challenges`.
     - 5-attempt server-side OTP lockout, 60-second uniform resend cooldown, and distributed rate limiting (`RATE_LIMIT_ENABLED=true` with Redis).
     - Generic 200 responses prevent exposing whether an email is on an institution's approved roster.

3. **Legacy / Staff / Demo Password Login (`/api/v1/auth/login`)**
   - Preserved for existing administrators, professors, demo accounts, and enrollment-number test workflows.
   - Newly onboarded institutional students do **not** create or require a password.

---

## 2. Institution Email Registration Policies

Configured per institution by an authorized administrator (`admin` or `super_admin`) in **University Settings (`/university/settings`)** via `PATCH /api/v1/institutions/{institution_id}`:

| Policy | Value | Behavior |
| :--- | :--- | :--- |
| **Option A (Recommended Default)** | `approved_emails` | Allows both personal (Gmail, Outlook, etc.) and official institutional emails, provided the exact normalized email is approved by the institution. |
| **Option B** | `institutional_domain_only` | Allows only approved emails whose domain exact-matches `institution.email_domain` (no substring checks). Fails closed if `email_domain` is not configured. |

Migration `0026` defaults existing institutions to `approved_emails` and backfills `institution_approved_emails` from active student memberships so existing accounts continue working without disruption.

---

## 3. Approved Student Roster & Bulk CSV Import

- Students **cannot** gain institutional access merely by authenticating with Google or submitting an email address.
- Administrators approve emails in **Admissions & Roster (`/university/admissions`)**:
  - Single-record approval (`POST /api/v1/institutions/{institution_id}/approved-emails`)
  - **CSV Bulk Import**:
    1. Download CSV template (`GET .../csv-template`) with columns `email,student_number,program,year_of_study`.
    2. Upload CSV for dry-run validation (`POST .../csv-preview`) showing valid, invalid, duplicate-in-file, and already-approved rows.
    3. Correct or remove invalid rows inline, then confirm transactional import (`POST .../csv-import-rows` or `POST .../csv-import`).
    4. Backend strictly binds all imported records to the authenticated admin's `institution_id`, hardcodes `approved_role="student"`, rejects unsupported roles or cross-institution values, enforces a 2 MB / 2,000-row limit, and rolls back atomically on any invalid row.
- Unapproved students attempting to log in are denied (`403 institution_approval_required`, no JWT issued) and directed to `/request-access` (`POST /api/v1/auth/request-access`) for administrator review.
- If an email is approved at multiple institutions, SyncShift presents an explicit **institution selector** (`POST /api/v1/auth/select-institution`) backed by a single-use short-lived selection token rather than silently selecting the first match.

---

## 4. Account Linking Protection

- SyncShift resolves returning Google users by their stable Google `sub` (`User.google_id`).
- It **never** auto-links a new Google identity to an existing account solely because email strings match (`409 email_exists`).
- Users link Google explicitly either while authenticated in **Settings → Security** (`POST /api/v1/auth/oauth/google/link`) or by proving password control (`POST /api/v1/auth/oauth/google/link-confirm`).
- Soft-deleted users and inactive/revoked memberships can never regain access through Google OAuth or passwordless login.

---

## 5. Administrator-Controlled Email Changes

Students can never edit `User.email` directly:

1. In **Settings → Account** (`/settings`), the student submits a proposed email and optional reason (`POST /api/v1/auth/email-change-requests`).
2. SyncShift sends a 6-digit OTP and verification link to the proposed address. The student verifies ownership (`POST /api/v1/auth/email-change-requests/verify`). `User.email` remains unchanged while pending.
3. The request appears in **Admissions & Roster → Email Change Requests** (`/university/admissions`) for institution administrators (`GET /api/v1/institutions/{institution_id}/email-change-requests`).
4. Before approval (`POST .../decision`), the backend verifies:
   - Acting user is an authorized admin of that institution and is **not** the requesting user (no self-approval).
   - Proposed email is verified, unique across `users`, and satisfies all affected institutions' email registration policies.
   - For multi-institution accounts, every affected institution must approve before `User.email` changes.
5. On final approval, SyncShift transactionally updates `User.email` (preserving `User.id`, schedules, enrollments, and linked OAuth `google_id`), updates `institution_approved_emails`, increments `User.session_version` (revoking existing JWT sessions), records an `AuditLog` entry, and notifies the student.

---

## 6. Required Environment Variables

### Frontend (`app/.env.local`)
```dotenv
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1
NEXT_PUBLIC_GOOGLE_CLIENT_ID=<your-google-web-client-id>
```

### Backend (`backend/.env`)
```dotenv
GOOGLE_CLIENT_ID=<same-google-web-client-id>
SMTP_HOST=<smtp-host>
SMTP_PORT=587
SMTP_USER=<smtp-username>
SMTP_PASS=<smtp-password>
SMTP_FROM=notifications@syncshift.app
PASSWORD_RESET_PUBLIC_URL=https://app.example.com
EMAIL_VERIFICATION_PUBLIC_URL=https://app.example.com
RATE_LIMIT_ENABLED=true
REDIS_URL=redis://127.0.0.1:6379/0
```

> **Production readiness note:** Live Google Sign-In and outbound email delivery (magic links, OTPs, and email-change verification) require configuring real Google OAuth client credentials and an authenticated SMTP provider in the target environment. Automated tests validate token verification, SMTP failure/unconfigured fail-closed handling, and state transitions using mocked provider responses.

---

## 7. Known Limitations & Follow-Up Maintenance

- **External Provider Verification:** Real Google OAuth login (`GOOGLE_CLIENT_ID` / `NEXT_PUBLIC_GOOGLE_CLIENT_ID`) and real outbound SMTP delivery (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`) remain unverified against external providers in local/CI test environments until deployment credentials are configured. See [OAuth & Email Setup](oauth-setup.md) for required authorized origins (`http://localhost:3000` / deployed origin) and redirect URIs, and [Production-Readiness Checklist](production-readiness-checklist.md) for staging verification steps.
- **Gemini SDK Migration Status:** Timetable import (`backend/app/services/gemini_timetable.py`) and the AI assistant (`backend/app/services/assistant_gemini.py`) now use the supported `google-genai` SDK (`google-genai>=1.0.0`) rather than deprecated `google.generativeai`. Live API verification requires setting `GEMINI_API_KEY`.
