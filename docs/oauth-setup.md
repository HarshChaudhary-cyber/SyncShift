# Google, Passwordless Email & Microsoft Sign-In Setup

Google Sign-In (`Continue with Google`) is the primary authentication method on `/login` once configured. Email verification fallback (magic link + 6-digit OTP) requires SMTP delivery settings, and legacy password sign-in remains available for staff, professor, and demo accounts. See [Authentication Flow](authentication-flow.md) for the complete institution-approved student registration and email-change architecture.

## Local configuration

Add the public IDs to the ignored local environment files:

`app/.env.local`:

```dotenv
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your-google-web-client-id
NEXT_PUBLIC_MICROSOFT_CLIENT_ID=your-microsoft-application-client-id
NEXT_PUBLIC_MICROSOFT_TENANT_ID=common
```

`backend/.env`:

```dotenv
GOOGLE_CLIENT_ID=your-google-web-client-id
MICROSOFT_CLIENT_ID=your-microsoft-application-client-id
MICROSOFT_TENANT_ID=common
ALLOWED_ORIGINS=http://localhost:3000
RATE_LIMIT_ENABLED=false

# Required for passwordless email fallback, signup verification, and email-change verification
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=smtp-user
SMTP_PASS=smtp-password
SMTP_FROM=notifications@syncshift.app
PASSWORD_RESET_PUBLIC_URL=http://localhost:3000
EMAIL_VERIFICATION_PUBLIC_URL=http://localhost:3000
```

Use the **same** Google ID in both files and the same Microsoft ID in both
files. Restart both development servers after changing environment files.
The rate limit setting above is for local development without Redis; keep
rate limiting enabled with a reachable Redis service in production.
Without real `GOOGLE_CLIENT_ID` and SMTP credentials, live Google OAuth and outbound email delivery will not run against external providers (the API returns explicit configuration errors rather than faking success).

## Provider registrations

- In Google Cloud, create or use a **Web application** OAuth client and add
  `http://localhost:3000` to its authorized JavaScript origins. See
  [Google's web OAuth setup](https://developers.google.com/identity/oauth2/web/guides/overview).
- In Microsoft Entra, add `http://localhost:3000/auth/microsoft/callback` as a
  redirect URI and enable **ID tokens** under implicit grant and hybrid flows.
  The app uses the current browser origin for this callback, so register your
  deployed origin too. If you use a single-tenant registration, set its tenant
  ID in both environment files instead of `common`. See
  [Microsoft's OpenID Connect setup](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc).

The app verifies Google tokens against the configured Google client ID and
Microsoft ID tokens against the configured Microsoft client ID, issuer, and
sign-in nonce. Provider credentials must be registered for each deployed origin.
