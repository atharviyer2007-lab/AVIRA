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
