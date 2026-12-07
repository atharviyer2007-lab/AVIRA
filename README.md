# AVIRA

AVIRA is a women’s health marketplace built with React, TypeScript, Express, tRPC, Drizzle, and MySQL-compatible storage. The public catalogue is intentionally empty until verified offerings are added; demo/sample catalogue content is disabled.

## Deploy to Render

1. Upload the contents of this folder to a GitHub repository you control. Keep it private if the source should not be public.
2. In Render, select **New → Blueprint**, connect the repository, and review `render.yaml` before creating the service.
3. Add the protected environment settings listed in [RENDER_DEPLOYMENT.md](RENDER_DEPLOYMENT.md). Never commit real secrets or a `.env` file.
4. Deploy only after the production database has been migrated and its backup/restore process verified.

Render builds with `pnpm install --frozen-lockfile && pnpm build` and starts with `pnpm start`. The health-check path is `/api/health`.

## Useful commands

- `pnpm check` — TypeScript check.
- `pnpm build` — production build.
- `pnpm db:migrate` — apply reviewed Drizzle migrations; requires `DATABASE_URL`.
- `pnpm admin:grant -- verified-account@example.com` — promote one existing, email-verified account to admin. Run only from a trusted operator terminal connected to the intended database.

Do not upload `node_modules`, `dist`, real environment files, or credentials. See `ASSET_SOURCES.md` for asset-rights review notes.

## M3: authentication, waitlist, and release checks

Before enabling authentication, review and apply the additive migration `drizzle/0010_m3_auth_waitlist.sql` to a backed-up test database, validate the schema, and only then apply it to production. A TiDB SQL Editor version is provided as `drizzle/0010_m3_auth_waitlist_pasteable.sql`. The migration invalidates existing administrator sessions; administrators must sign in again and enroll/verify TOTP before receiving an admin session. No migration is run automatically by Render.

Configure these Render variable names (never commit their values): `GOOGLE_CLIENT_ID`, `ADMIN_NOTIFY_EMAILS`, and `ADMIN_2FA_ENCRYPTION_KEY`, alongside the existing `DATABASE_URL`, `AVIRA_SESSION_SECRET`, `AVIRA_SESSION_AUDIENCE`, `PUBLIC_APP_ORIGIN`, `AVIRA_ALLOWED_ORIGINS`, `PASSWORD_AUTH_ENABLED`, `PASSWORD_EMAIL_PROVIDER`, `RESEND_API_KEY`, and `PASSWORD_EMAIL_FROM`. See [RENDER_DEPLOYMENT.md](RENDER_DEPLOYMENT.md) for setup. The 2FA encryption key is generated locally with `openssl rand -hex 32`; it must be stored as a protected Render secret. Verify your Resend sender/domain (including SPF, DKIM and DMARC) and Google OAuth client configuration with their respective providers before turning on sign-in.

Email-code sign-in, password verification/recovery and waitlist messages use the shared Resend helper. Waitlist interests are fixed choices, consent version/text/time are persisted, and the private withdrawal link is read-only until the user presses the delete button. Review delivery status in the MFA-protected admin waitlist view. Booking, payments, home collection, notifications, reports and partner documents remain disabled; do not enable them without the required verified integrations and human review.

The official TiDB backup/restore documentation reviewed for this milestone and the scope of that verification are in [docs/M3_VERIFIED_SOURCE_NOTES.md](docs/M3_VERIFIED_SOURCE_NOTES.md). No backup/restore was performed against the live project. Complete and document an actual restore drill before production cutover.

The sitemap is intentionally empty and all current routes default to `noindex,nofollow` because the current page templates are previews, not genuine published clinical/provider content. Keep the catalogue visibility condition `isPublished = 1 AND isDemo = 0`; do not create location pages before real local provider data exists. District ingestion and data refresh are not part of M3; the LGD source/license and refresh workflow must be established in M1 before adding district records.

Validation commands are `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm build`, and `pnpm test`. The database-independent tests do not replace the required production-like integration tests for Resend, TiDB migrations, email-code attempt counters, waitlist persistence/withdrawal, or real Google OAuth configuration.
