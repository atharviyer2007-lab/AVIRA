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

`AVIRA_SESSION_AUDIENCE` is set in the blueprint to `avira-production`; use the same stable value for this one deployment environment. Keep password authentication enabled only after the database and Resend sender are ready.

## 3. Apply database migrations carefully

Review the SQL migrations in `drizzle/` and apply them to the new production database only after verifying a backup and restore path. This bundle does not run production migrations automatically.

## 4. Grant administrator access

Create and verify the intended account through email authentication. Then run `pnpm admin:grant -- exact-email@example.com` from a trusted operator environment with the production database connection configured. The command checks the exact email and verification status; administrator rights are not assigned automatically.

## 5. Verify deployment

Wait for the Render deploy to finish, check `/api/health`, test email verification and sign-in, and confirm the granted administrator can access `/admin`. Booking, payments, notifications, reports, and partner documents are disabled by default and require separate implementation/configuration review before enabling.
