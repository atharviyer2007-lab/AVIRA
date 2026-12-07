# Deploy AVIRA on Render

## 1. Upload the source

Create a GitHub repository from this bundle and connect it to Render as a Node web service. The included `render.yaml` defines the build, start command, health-check route, and required runtime settings.

## 2. Configure protected environment values

In the Render service's Environment settings, provide:

- `DATABASE_URL`: TLS-enabled MySQL-compatible database connection string.
- `AVIRA_SESSION_SECRET`: a random secret of at least 32 characters; keep it private.
- `PUBLIC_APP_ORIGIN`: the deployed HTTPS service origin.
- `AVIRA_ALLOWED_ORIGINS`: the permitted browser origin(s), including the deployed origin.
- `RESEND_API_KEY`: protected Resend API key.
- `PASSWORD_EMAIL_FROM`: verified sender address for the domain configured in Resend.
- `GOOGLE_CLIENT_ID`: Google OAuth web client ID. Configure the same client ID in Google Identity Services and Render; the server verifies ID-token audience, issuer, expiry, and verified email.
- `ADMIN_NOTIFY_EMAILS`: semicolon- or comma-separated administrator notification addresses. Admin email contains only name, PIN code, interest, and the authenticated dashboard link.
- `ADMIN_2FA_ENCRYPTION_KEY`: 64 hexadecimal characters used for AES-256-GCM encryption of administrator TOTP secrets. Generate it locally with `openssl rand -hex 32`; do not commit or send it in chat.

`AVIRA_SESSION_AUDIENCE` is set in the blueprint to `avira-production`; use the same stable value for this one deployment environment. Keep password authentication enabled only after the database and Resend sender are ready. The other new names are `GOOGLE_CLIENT_ID`, `ADMIN_NOTIFY_EMAILS`, and `ADMIN_2FA_ENCRYPTION_KEY`.

## 3. Apply database migrations carefully

Review the SQL migrations in `drizzle/` and apply them to the new production database only after verifying a backup and restore path. This bundle does not run production migrations automatically.

For M3, inspect `drizzle/0010_m3_auth_waitlist.sql` and the pasteable equivalent at `drizzle/0010_m3_auth_waitlist_pasteable.sql`. The migration revokes pre-existing admin sessions by incrementing their session versions. Do not run it against a database until its schema and backup have been checked.

## 3a. Required 0012 deployment warning

Apply migration 0012 to a backed-up database BEFORE deploying this version. The code reads the lifeStage column, and pages will fail if the column does not exist.

Required SQL load order (try all of these on a backed-up test database first):

1. `drizzle/0011_test_content.sql`
2. `sql/catalogue_seed_2.sql`
3. `sql/test_content_seed.sql`
4. `sql/0012_life_stage_filters_pasteable.sql`

Do not run these automatically as part of deployment.

## 4. Grant administrator access

Create and verify the intended account through email authentication. Then run `pnpm admin:grant -- exact-email@example.com` from a trusted operator environment with the production database connection configured. The command checks the exact email and verification status; administrator rights are not assigned automatically.

## 5. Verify deployment

Wait for the Render deploy to finish, check `/api/health`, test email verification and sign-in, and confirm the granted administrator can access `/admin`. Booking, payments, notifications, reports, and partner documents are disabled by default and require separate implementation/configuration review before enabling.

At first admin sign-in after migration, use the setup key/otpauth URI displayed by the admin login flow to enroll an authenticator, then enter a current six-digit code. Confirm access to `/admin` and a private-document route only after MFA. If `ADMIN_2FA_ENCRYPTION_KEY` is lost, existing encrypted TOTP seeds cannot be decrypted; plan a controlled admin re-enrollment before replacing it.

Email-code login reuses the existing Resend configuration. The waitlist accepts only fixed-interest choices, records the displayed consent version and text, and emails a private withdrawal URL. A GET of that URL is read-only; deletion requires the explicit button. Check the admin waitlist delivery-status panel after testing both Resend delivery and a simulated failure.

Sitemap is intentionally empty and all routes default to noindex while current page templates remain previews. Do not submit placeholder pages for indexing. The official TiDB source read during this milestone and the limits of verification are recorded in [docs/M3_VERIFIED_SOURCE_NOTES.md](docs/M3_VERIFIED_SOURCE_NOTES.md); no restore was run against the live project.
