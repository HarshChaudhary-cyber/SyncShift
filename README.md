# SyncShift

SyncShift is a university scheduling platform that helps students manage their academic timetable, work shifts, and personal commitments while giving institutions tools to create, manage, publish, and evaluate timetables.

> **Project stage:** SyncShift is currently an **evaluation and development project**. Automated verification and synthetic demo datasets are in place, but it is **not yet approved for production university deployment or real student records**. See [Current Project Status and Limitations](#current-project-status-and-limitations) and [the readiness review](docs/university-readiness-review.md).

---

## Table of Contents

1. [Project Introduction](#project-introduction)
2. [Main Features](#main-features)
3. [Authentication and Security](#authentication-and-security)
4. [Screenshots and User Interface](#screenshots-and-user-interface)
5. [Technology Stack](#technology-stack)
6. [Architecture](#architecture)
7. [Project Directory Structure](#project-directory-structure)
8. [Installation and Local Development](#installation-and-local-development)
9. [Environment Variables](#environment-variables)
10. [Demo and Testing](#demo-and-testing)
11. [Current Project Status and Limitations](#current-project-status-and-limitations)
12. [Roadmap](#roadmap)
13. [Contributing](#contributing)
14. [License](#license)
15. [Contact and Project Links](#contact-and-project-links)

---

## Project Introduction

### What SyncShift Does
Higher-education students frequently juggle university lectures and labs alongside part-time or full-time jobs, commuting, study deadlines, and personal obligations. Meanwhile, university administrators often construct and publish timetables without visibility into how schedule changes affect student work shifts, room capacity, or instructor assignments.

SyncShift connects both sides inside one multi-tenant workspace:
- **Students** view official enrolled classes alongside personal shifts, study tasks, availability constraints, and schedule conflict alerts.
- **Professors** view assigned teaching sections, class workspaces, announcements, and teaching preparation schedules.
- **University administrators** manage departments, courses, sections, rooms, terms, faculty assignments, approved student rosters, timetable drafts, pre-publication impact analysis, and institutional analytics.

---

## Main Features

### Student Portal (Implemented)
- **Personal Calendar & Unified Schedule:** Combines university-managed class meetings (`sections` and published `timetables`) with private shifts, study sessions, and recurring personal events, with drag-and-drop single-occurrence or series overrides (`this`, `following`, `all`).
- **University Timetable Sync & Imports:** Automatic sync from enrolled sections plus manual timetable imports from `.ics`, `.csv`, spreadsheets, documents, and scanned files (`app/routers/import_ics.py`, `app/routers/import_file.py`).
- **Work Shifts, Travel Buffers & Conflict Detection:** Detects overlaps between classes, shifts, and personal commitments while respecting minimum transition times and work-hour limits.
- **Study Tasks & Smart Planner:** Heuristic study-block scheduling (`backend/app/services/smart_planner/`) that treats enrolled university classes, work shifts, and blackout constraints as fixed anchors and supports preview before apply/revert.
- **Notifications:** In-app notification inbox, preferences, differential alerts when a published timetable changes room, faculty, or time, and VAPID Web Push support (when keys are configured).
- **AI Scheduling Assistant:** Context-aware assistant drawer (`backend/app/routers/assistant.py`) backed by deterministic backend query/action tools and Gemini API integration (when `GEMINI_API_KEY` is configured).

### University Portal (Implemented)
- **Institution & Academic Resource Management:** Multi-tenant management of departments, academic terms, courses, sections, rooms, and faculty teaching assignments.
- **Timetable Creation, Versioning & Publishing:** Draft creation, review submission, approval, atomic publication, and version history (`Draft` -> `In Review` -> `Approved` -> `Published`).
- **Pre-Publication Impact Analysis:** Simulates proposed schedule changes to identify room conflicts, faculty overlaps, capacity issues, and aggregate student shift conflicts without exposing private student block details.
- **Admissions, Rosters & Email Governance:** Institution-scoped approved email lists, bulk CSV student import with row preview/validation, access-request review, institution email policy configuration, and email-change approvals.
- **Analytics & Audit Logs:** Aggregate utilization, congestion, and conflict-risk metrics alongside institution-scoped audit history (`AuditLog` and `AcademicHistory`).

### Feature Maturity Distinction
- **Implemented & Automated-Test Covered:** Core student/university portals, passwordless student authentication flows, CSV roster import, email-change approvals, RBAC/multi-tenant boundaries, smart planner, impact analysis, and differential timetable notifications.
- **Requires External Configuration / Not Live-Verified in CI:** Live Google OAuth sign-in, live Microsoft Entra OAuth sign-in, live outbound SMTP email delivery, live Gemini AI calls, and live Web Push notification delivery.
- **Planned / Follow-Up:** Automated external SIS/ERP roster sync, reconciliation of remaining `alembic check` schema metadata diffs, and formal production security sign-off.

---

## Authentication and Security

SyncShift uses an **institution-approved, passwordless-first student authentication model** while remaining backward-compatible with existing staff, professor, administrator, and demo accounts. See [docs/authentication-flow.md](docs/authentication-flow.md) and [docs/oauth-setup.md](docs/oauth-setup.md) for full details.

- **Primary Login — Continue with Google (`/login`):**
  - Verifies Google ID tokens on the backend (`backend/app/services/oauth_service.py`) for signature (Google JWKS or Google tokeninfo fallback), issuer (`accounts.google.com` / `https://accounts.google.com`), configured `GOOGLE_CLIENT_ID` audience, expiration, `email_verified`, and stable Google subject (`sub`).
  - **Google Sign-In proves Google account ownership only — it never independently proves university enrollment or grants automatic institutional membership.** Even when a token includes a Workspace hosted-domain (`hd`) claim, SyncShift treats it only as a domain consistency check alongside an explicit administrator-approved database record.
- **Fallback Login — Passwordless Email OTP & Magic Link:**
  - Supports both personal providers (e.g., Gmail, Outlook) and official institutional email addresses when allowed by the institution's policy.
  - Issues single-use tokens/6-digit OTPs stored only as domain-separated SHA-256 token hashes and keyed HMAC-SHA256 OTP hashes (`passwordless_auth_challenges`) with 10-minute expiration, 5-attempt lockout, 60-second resend cooldown, rate limiting, and generic responses to prevent roster/account enumeration.
- **Institution-Approved Student Access & Policies:**
  - Students cannot self-register directly into an institution or select their own institutional role.
  - Unapproved users receive an explicit denial (`403 institution_approval_required`, no JWT issued) and can submit a Request Access form (`/request-access`).
  - Administrators configure one of two policies per institution:
    - **Option A — Approved Email Addresses (Default):** Allows approved personal or institutional addresses matched exactly after normalization.
    - **Option B — Official Institutional Email Only:** Requires both an approved roster record and an exact domain match against the institution's configured `email_domain` (failing closed if unconfigured).
- **Bulk CSV Student Roster Import:**
  - Administrators can download a CSV template (`email,student_number,program,year_of_study`), preview valid/invalid/duplicate rows before importing, fix or drop rows, and commit atomically. Institution binding and `approved_role="student"` are strictly enforced server-side.
- **Administrator-Approved Student Email Changes:**
  - Students cannot directly modify `User.email`. They submit a request in `/settings`, verify ownership of the new address via OTP/link, and wait for an authorized institution administrator (never themselves) to approve or reject the request.
  - Multi-institution memberships require approval across all affected institutions before the global email changes. Approval preserves internal `user.id`, academic records, schedules, and linked OAuth identities, updates approved roster rows, creates an audit record, and increments `session_version` to revoke prior sessions.
- **Account Linking & Legacy Login Compatibility:**
  - Existing accounts are **never** automatically linked to a Google `sub` solely because email strings match; explicit authenticated linking or password confirmation is required.
  - Soft-deleted users and inactive memberships cannot regain access via OAuth or passwordless login.
  - Password login (`/api/v1/auth/login`) and password recovery remain intact for administrators, professors, legacy accounts, and synthetic demo accounts.

---

## Screenshots and User Interface

The screenshots below were captured from SyncShift workspace builds in `docs/screenshots/`:

| Landing Experience (Dark) | Student Workspace |
| :---: | :---: |
| ![SyncShift Landing Page](docs/screenshots/landing/desktop-dark.jpg) | ![Student Workspace Dashboard](docs/screenshots/auth-workspace/student-workspace.jpg) |

| Professor Workspace | University Administration |
| :---: | :---: |
| ![Professor Workspace Dashboard](docs/screenshots/auth-workspace/professor-workspace.jpg) | ![University Administration Portal](docs/screenshots/auth-workspace/admin-workspace.jpg) |

> **Contribution note:** The workspace and landing captures above reflect the October 2026 UI baseline. Updated screenshots specifically showcasing the passwordless `/login` view, `/request-access`, student email-change settings, and `/university/admissions` CSV import screens can be contributed in `docs/screenshots/`.

---

## Technology Stack

Verified directly against [app/package.json](app/package.json), [backend/requirements.txt](backend/requirements.txt), and repository configuration files:

- **Frontend:** Next.js `16.3.4` (App Router, Turbopack), React `19.2.8`, TypeScript `5`, Tailwind CSS `4`, `@react-oauth/google`, `@dnd-kit/core`, `framer-motion`, `date-fns`, `react-datepicker`, `react-hook-form`, `@heroicons/react`
- **Backend:** Python (`3.11`–`3.13`), FastAPI (`>=0.115.0`), Uvicorn, Pydantic v2 & `pydantic-settings`, SQLAlchemy `2.0`, Alembic (`26` versioned migrations), `psycopg2-binary` (PostgreSQL) / SQLite
- **Authentication & Security:** `authlib`, `python-jose`, `pyjwt`, `passlib[bcrypt]`, `bcrypt`, distributed rate limiting via `redis` (`Redis 7` in CI/Docker)
- **Timetable Parsing, AI & Notifications:** `google-genai` (migrated from deprecated `google-generativeai`), `icalendar`, `pdfplumber`, `python-docx`, `python-pptx`, `pytesseract` (Tesseract OCR), `Pillow`, `openpyxl`, `xlrd`, `pywebpush`, `apscheduler`
- **Testing & Tooling:** `pytest` + `httpx` (backend), Node.js built-in test runner (`node --test`) + ESLint `9` + Next.js production build (frontend), Docker & Docker Compose (`compose.yaml`, `compose.distributed.yaml`)

---

## Architecture

```mermaid
flowchart LR
    Browser["Next.js App (app/)<br/>Student, Professor & Admin UI"] -->|"REST JSON + Bearer JWT"| API["FastAPI Backend (backend/)"]

    subgraph API_Services["Backend Routers & Services"]
        Auth["Auth & Institution Auth<br/>(Google OAuth, Email OTP/Magic Link, Email Change)"]
        Acad["University Operations<br/>(Courses, Sections, Timetables, Impact, Admissions)"]
        Plan["Student Services<br/>(Calendar, Conflicts, Smart Planner, Notifications)"]
        Assist["AI Assistant & Importers<br/>(Gemini API + Deterministic Tools)"]
    end

    API --> API_Services
    API_Services --> DB[("SQLAlchemy + Alembic<br/>SQLite (dev) / PostgreSQL (prod)")]
    API_Services --> Redis[("Redis<br/>Distributed Rate Limiting")]
    Auth -.->|"ID Token Verification (when configured)"| Google["Google OAuth / JWKS"]
    Auth -.->|"OTP / Magic Link Email (when configured)"| SMTP["SMTP Server"]
    Assist -.->|"Optional LLM Parsing / Chat"| Gemini["Google Gemini API"]
```

- **Frontend (`app/`):** Multi-role Next.js App Router application organizing public/auth views (`/`, `/login`, `/signup`, `/request-access`, `/verify-email`), student scheduling pages (`/student/*`, `/calendar`, `/planner`, `/settings`), shared classes (`/classes`), and university administration (`/university/*`).
- **Backend API (`backend/`):** Modular FastAPI routers under `backend/app/routers/` backed by domain services in `backend/app/services/`. All endpoints normalize client errors cleanly and enforce JWT, `session_version`, RBAC, and tenant `institution_id` scoping via FastAPI dependencies (`backend/app/dependencies.py`).
- **Database & Migrations:** Startup checks `EXPECTED_ALEMBIC_HEAD` in `backend/app/main.py` rather than auto-creating unversioned tables; schema changes flow strictly through Alembic migrations (`backend/alembic/versions/0001` through `0026`).

---

## Project Directory Structure

```text
SyncShift/
├── .github/workflows/ci.yml           # GitHub Actions CI (migrations, pytest + Redis, frontend test/lint/build)
├── compose.yaml                       # Local container stack (frontend, backend, Redis 7)
├── compose.distributed.yaml           # Multi-instance backend + Nginx load balancer + Redis demo topology
├── compose.production.example.yaml    # Reference production-like Compose topology (PostgreSQL 16, Redis 7, healthchecks)
├── Dockerfile                         # Backend FastAPI + Tesseract + Alembic entrypoint image
├── start.bat / start.sh               # Local convenience launch scripts (Windows / Unix)
├── README.md
│
├── backend/
│   ├── alembic/versions/              # 26 sequential Alembic schema migrations (0001..0026)
│   ├── app/
│   │   ├── config.py                  # Settings loaded from environment variables
│   │   ├── dependencies.py            # CurrentUser, JWT verification, RBAC & tenant guards
│   │   ├── main.py                    # FastAPI app, startup checks, middleware, routers
│   │   ├── models/                    # SQLAlchemy models (User, Institution, InstitutionApprovedEmail, etc.)
│   │   ├── routers/                   # auth, institution_auth_admin, academic_admin, timetables, students, etc.
│   │   ├── schemas/                   # Pydantic request/response schemas
│   │   └── services/                  # oauth_service, email_verification, institution_auth, smart_planner, etc.
│   ├── requirements.txt
│   ├── seed_demo.py                   # Idempotent synthetic demo database generator (SSDEMO)
│   ├── verify_migrations.py           # Fresh SQLite migration + API smoke verification
│   └── test_*.py                      # Pytest backend security, auth, planning & multi-tenant test suites
│
├── app/
│   ├── app/                           # Next.js App Router pages (login, request-access, settings, student/, university/)
│   ├── components/                    # Auth, calendar, settings, UI primitives, and workspace components
│   ├── context/                       # AuthContext & ThemeContext
│   ├── hooks/                         # Custom hooks (useAuth, etc.)
│   ├── lib/                           # API client (api.ts), session-policy, timezone & formatting helpers
│   ├── scripts/                       # Node unit test suites (session.test.mjs, preferences.test.mjs)
│   ├── Dockerfile                     # Frontend production container image
│   └── package.json
│
└── docs/
    ├── authentication-flow.md         # Detailed passwordless auth, policies, CSV import & email-change flow
    ├── oauth-setup.md                 # Google Cloud, Microsoft Entra & SMTP setup instructions
    ├── demo-testing.md                # Synthetic demo dataset & role verification instructions
    ├── university-readiness-review.md # Assessment of verified controls and production blockers
    ├── security.md                    # Security hardening reference
    └── screenshots/                   # Captured UI screenshots
```

---

## Installation and Local Development

### Prerequisites
- **Python:** `3.11`, `3.12`, or `3.13`
- **Node.js:** `v20.9+` and `npm`
- **Git**
- Optional (for OCR/legacy Word timetable file extraction): `tesseract-ocr` and `antiword`
- Optional (for distributed rate limiting & containerized stack): Redis 7 or Docker Desktop

---

### Option 1: Windows Setup (PowerShell) — Recommended

#### 1. Clone the repository
```powershell
git clone https://github.com/HarshChaudhary-cyber/SyncShift.git
cd SyncShift
```

#### 2. Set up and run the Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt

# Copy environment template and configure values
Copy-Item .env.example .env

# Run database migrations (mandatory before starting the API)
alembic upgrade head

# Start the FastAPI server
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```
API docs are available at `http://127.0.0.1:8000/docs`.

#### 3. Set up and run the Frontend (new terminal)
```powershell
cd app
npm install

# Copy frontend environment template
Copy-Item .env.example .env.local

# Start the Next.js development server
npm run dev
```
Open `http://localhost:3000`. On Windows, you can also run `start.bat` from the repository root once dependencies and migrations are prepared.

---

### Option 2: macOS / Linux Setup

```bash
git clone https://github.com/HarshChaudhary-cyber/SyncShift.git
cd SyncShift

# Backend
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
cp .env.example .env
alembic upgrade head
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In a second terminal:
```bash
cd app
npm install
cp .env.example .env.local
npm run dev
```
Or run `./start.sh` from the repository root after initial setup.

---

### Option 3: Docker Compose (Local Demo Topology)

`compose.yaml` starts `frontend` (`:3000`), `backend` (`127.0.0.1:8000`), and `redis` (`127.0.0.1:6379`):

```powershell
# PowerShell: supply unique non-default secrets (do not commit them)
$env:JWT_SECRET = (& backend\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))")
$env:SECRET_KEY = $env:JWT_SECRET
docker compose up --build
```
> Note: `compose.yaml` runs in `ENV=development` with SQLite mounted to a Docker volume; it is intended for local evaluation only, not production deployment.

---

## Environment Variables

Templates are provided at [backend/.env.example](backend/.env.example) and [app/.env.example](app/.env.example). Never commit `.env` or `.env.local` files containing real secrets.

### Backend (`backend/.env`)

| Variable | Example Placeholder | Purpose |
| :--- | :--- | :--- |
| `ENV` | `development` | Runtime mode (`development`, `staging`, `production`, `test`) |
| `DATABASE_URL` | `sqlite:///./syncshift.db` | SQLAlchemy connection URL (SQLite or PostgreSQL) |
| `JWT_SECRET` | `your_unique_random_secret_min_32_chars` | HMAC signing key for JWTs and keyed OTP hashing (`ENV=production` rejects defaults) |
| `SECRET_KEY` | `your_unique_random_secret_min_32_chars` | Fallback application secret synchronized with `JWT_SECRET` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `10080` | JWT lifetime in minutes (default 7 days) |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated exact CORS origins |
| `GOOGLE_CLIENT_ID` | `your_google_web_client_id` | Google OAuth Web client ID for ID-token `aud` verification (no client secret required for the ID-token flow) |
| `MICROSOFT_CLIENT_ID` | `your_microsoft_application_client_id` | Optional Microsoft Entra application client ID |
| `MICROSOFT_TENANT_ID` | `common` | Microsoft tenant ID (`common` or specific tenant UUID) |
| `SMTP_HOST` | `your_smtp_host` | SMTP server host for magic links, OTPs, verification & password resets |
| `SMTP_PORT` | `587` | SMTP port (`STARTTLS`) |
| `SMTP_USER` | `your_smtp_username` | SMTP login username |
| `SMTP_PASS` | `your_smtp_password` | SMTP login password |
| `SMTP_FROM` | `notifications@syncshift.app` | Sender email address |
| `EMAIL_VERIFICATION_PUBLIC_URL` | `http://localhost:3000` | Trusted frontend origin used in verification/magic links |
| `PASSWORD_RESET_PUBLIC_URL` | `http://localhost:3000` | Trusted frontend origin used in password reset links |
| `RATE_LIMIT_ENABLED` | `false` | Enables Redis rate limiting (`true` recommended with reachable `REDIS_URL`) |
| `REDIS_URL` | `redis://127.0.0.1:6379/0` | Redis connection URI |
| `GEMINI_API_KEY` | `your_gemini_api_key` | Optional Google Gemini API key for AI assistant & timetable import |
| `GEMINI_MODEL` | `gemini-flash-latest` | Gemini model name |
| `CAPTCHA_ENFORCE` / `CAPTCHA_SECRET_KEY` | `false` / `your_turnstile_secret` | Optional Cloudflare Turnstile enforcement |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | `your_vapid_keys` | Optional Web Push notifications |

### Frontend (`app/.env.local`)

| Variable | Example Placeholder | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:8000/api/v1` | Backend API base URL |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | `your_google_web_client_id` | Must match `GOOGLE_CLIENT_ID` in `backend/.env` |
| `NEXT_PUBLIC_MICROSOFT_CLIENT_ID` | `your_microsoft_application_client_id` | Optional Microsoft client ID |
| `NEXT_PUBLIC_MICROSOFT_TENANT_ID` | `common` | Microsoft tenant setting |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | `your_turnstile_site_key` | Optional Cloudflare Turnstile site key |

See [docs/oauth-setup.md](docs/oauth-setup.md) for Google Cloud authorized JavaScript origin settings and Microsoft Entra redirect URI details (`http://localhost:3000/auth/microsoft/callback`).

---

## Demo and Testing

### Automated Tests & Checks (No External Provider Credentials Required)

Local development and automated test suites run against an isolated temporary SQLite database and mocked OAuth/SMTP/Gemini layers when live credentials are absent.

```powershell
# Backend migrations & smoke check (from backend/)
.\.venv\Scripts\python.exe verify_migrations.py

# Backend test suite (excluding live Docker/upload server scripts)
.\.venv\Scripts\python.exe -m pytest --ignore=test_live_docker_scenarios.py --ignore=test_live_image_upload.py

# Targeted authentication & tenant security suites
.\.venv\Scripts\python.exe -m pytest test_institution_approved_auth.py test_oauth_endpoints.py test_email_verification.py test_auth_real.py test_university_login.py test_security_hardening_n11.py

# Frontend unit tests, ESLint & production build (from app/)
npm test
npm run lint
npm run build
```

On macOS/Linux, activate `.venv/bin/activate` and replace `.\.venv\Scripts\python.exe` with `python`.

- **Automated vs. External Integration Coverage:**
  - *Automated:* Google token claim/signature validation logic, OAuth rejection & non-auto-linking, OTP/magic-link single-use hashing, cooldowns, lockouts, Option A/B email policies, CSV bulk import validation/rollback, admin email-change approval & session revocation, fail-closed `503` errors when `GOOGLE_CLIENT_ID` or `SMTP_*` are unconfigured, RBAC/IDOR checks, smart planner, analytics, and frontend `node --test` + Next.js TypeScript/Turbopack build.
  - *Requires Real External Credentials:* Live Google Sign-In popup/token issuance from Google Cloud, live Microsoft Entra login, live SMTP email delivery, and live Gemini API requests.

### Synthetic Local Demo Dataset & Accounts

SyncShift includes a synthetic university seed script (`backend/seed_demo.py`) for local evaluation (`SyncShift Demo University`, code `SSDEMO`) using an isolated database (`backend/syncshift-demo.db`). Follow the full PowerShell setup commands in [docs/demo-testing.md](docs/demo-testing.md).

The following synthetic credentials are intentionally configured solely for local demo evaluation on seeded `syncshift-demo.db` (these are not real email inboxes and must **never** be used in production):

| Role | Demo Email | Demo Password |
| :--- | :--- | :--- |
| University Administrator (`super_admin`) | `admin.demo@ssdemo.example` | `SyncAdmin2026!` |
| Professor 1 | `teacher.one@ssdemo.example` | `SyncTeacher1!2026` |
| Professor 2 | `teacher.two@ssdemo.example` | `SyncTeacher2!2026` |
| Student 1 | `student.one@ssdemo.example` | `SyncStudent1!2026` |
| Student 2 | `student.two@ssdemo.example` | `SyncStudent2!2026` |

> Students on the demo university roster can also test passwordless flows (`Continue with Google` / email verification) once real Google Cloud / SMTP settings are configured, and admins can test `/university/admissions` and `/university/settings` directly.

---

## Current Project Status and Limitations

- **Evaluation/Development Stage:** SyncShift has not been approved by or deployed for a production university. Automated tests do not substitute for an independent security audit, load testing, operational runbooks, backup/restore drills, or institutional data-privacy sign-off.
- **Unverified Live External Providers:** Real Google OAuth login, Microsoft OAuth login, outbound SMTP email delivery, Gemini API timetable extraction, and Web Push delivery require external provider accounts/credentials not present in CI.
- **Schema Metadata Parity:** `alembic upgrade head` (`0001`–`0026`) passes cleanly on fresh SQLite databases, but as recorded in [docs/university-readiness-review.md](docs/university-readiness-review.md) and [docs/production-readiness-checklist.md](docs/production-readiness-checklist.md), some index/type/foreign-key metadata differences between historical migrations and SQLAlchemy models (`alembic check`) remain to be reconciled in a dedicated PostgreSQL migration before rollout.
- **Lint & Dependency Hygiene:** `npm run lint` passes with `0` errors alongside pre-existing ESLint warnings (`171` total warnings across the app), and production deployment requires completing the controls in [docs/production-readiness-checklist.md](docs/production-readiness-checklist.md).

---

## Roadmap

### Completed
- Multi-tenant university resource modeling (institutions, departments, courses, sections, rooms, terms, faculty assignments)
- Student unified calendar, shift tracking, travel buffers, conflict detection, and Smart Planner
- Timetable versioning, pre-publication impact analysis, differential notifications, and institutional analytics
- Institution-approved passwordless authentication (`Continue with Google` + email OTP/magic-link fallback), Option A/B email policies, CSV student roster import, and administrator-approved email changes
- Migrated Gemini timetable extraction and assistant tool calling to the supported `google-genai` SDK
- GitHub Actions CI covering SQLite + PostgreSQL 16 migrations, backend `pytest` + Redis 7, and frontend tests, ESLint, and production build
- Reference production-like Docker Compose topology (`compose.production.example.yaml`), `/health` probe, and focused security findings report (`docs/security-findings-report.md`)

### In Progress
- Live staging verification of external Google Cloud OAuth and authenticated SMTP email delivery with real credentials
- Incremental cleanup of remaining ESLint warnings and third-party Python deprecation warnings (`Starlette`/`authlib`)

### Planned
- Reconciliation migration for remaining SQLAlchemy/Alembic metadata diffs (`alembic check`) and PostgreSQL staging rehearsal
- Student Information System (SIS) / registrar sync adapters and formal institutional security/accessibility review

---

## Contributing

Contributions are welcome during development:

1. Fork the repository on GitHub.
2. Create a descriptive branch from `main` (for example, `git checkout -b feat/my-improvement`).
3. Make focused changes without adding `.env` files, database binaries, or credentials.
4. Run verification checks before opening a pull request:
   - Backend: `verify_migrations.py` and `pytest --ignore=test_live_docker_scenarios.py --ignore=test_live_image_upload.py`
   - Frontend: `npm test`, `npm run lint`, and `npm run build`
5. Open a pull request against `main` summarizing your changes and test output.

---

## License

No `LICENSE` file is currently present in this repository. All rights remain reserved by the repository author until an explicit license is chosen and added.

> **Maintainer reminder:** Choose an appropriate software license (for example, MIT, Apache-2.0, or proprietary internal license) and commit a root `LICENSE` file before publishing releases or accepting external distribution.

---

## Contact and Project Links

- **GitHub Repository:** https://github.com/HarshChaudhary-cyber/SyncShift
- **Issues & Pull Requests:** https://github.com/HarshChaudhary-cyber/SyncShift/issues
- **Detailed Documentation:**
  - [Authentication & Approved Registration Architecture](docs/authentication-flow.md)
  - [OAuth & SMTP Provider Setup](docs/oauth-setup.md)
  - [Local Demo & Testing Guide](docs/demo-testing.md)
  - [Production-Readiness Checklist & Real-Provider Test Plan](docs/production-readiness-checklist.md)
  - [Security Findings & Architecture Review Report](docs/security-findings-report.md)
  - [University Readiness Review](docs/university-readiness-review.md)
