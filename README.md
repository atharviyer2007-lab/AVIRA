# AVIRA admin panel

AVIRA is a self-contained Node.js/Express landing page and administration panel with multiple administrators, manual UPI payments, protected diagnostic-report downloads, analytics, audit logs, and CSV exports. Application data and uploaded PDFs are stored in TiDB Cloud through `mysql2`; no JSON file, local report directory, or Render persistent disk is required.

## Report payment workflow

An owner or manager uploads a PDF, enters the customer details and INR price, and receives a private bearer link. The customer sees the report in a locked state, pays the configured UPI ID, and submits the UPI reference or UTR. An administrator checks the transaction in the bank or UPI application and marks the report as paid. Only then does the server return the PDF bytes for download. A UPI ID alone cannot verify payments automatically; automatic verification requires a merchant provider such as Razorpay with API credentials and webhooks.

Keep customer links private because they are bearer links. The server checks the paid status on every download request, so changing the URL or calling the endpoint directly does not bypass approval.

## Features

The app provides an environment-configured primary owner, additional manager or owner administrators, signed HTTP-only sessions, login rate limiting, security headers, audit logging, a user directory, manual UPI payment records, editable UPI settings, locked diagnostic reports, revenue and status analytics, and CSV exports. PDFs are limited to 5 MB and are stored in a TiDB `LONGBLOB` column.

## TiDB Cloud setup

Create a TiDB Cloud Starter or Essential cluster and copy its MySQL connection string from the Connect dialog. Public TiDB connections require TLS. The app parses `DATABASE_URL`, uses `mysql2/promise`, enables TLS with `minVersion: TLSv1.2`, and uses the system certificate roots. Tables are created automatically at startup with `CREATE TABLE IF NOT EXISTS`; `sql/schema.sql` is included for inspection or manual provisioning.

The URL has this form:

```text
mysql://USERNAME:PASSWORD@HOST:4000/DATABASE_NAME
```

Do not commit this value to GitHub. The password and URL are never written to application logs.

## Run locally

```bash
npm ci
cp .env.example .env
# Set DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, and SESSION_SECRET in .env.
npm start
```

Open `http://localhost:3000`. Admin login is at `/admin/login`; customer report links use `/report-access?token=...`.

## Upload to GitHub

```bash
git init
git add .
git commit -m "Migrate AVIRA storage to TiDB Cloud"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
git push -u origin main
```

Do not commit `.env`, passwords, connection strings, `node_modules`, or test PDFs.

## Deploy on Render free plan

Connect the repository in Render with **New → Blueprint**. The included `render.yaml` keeps `plan: free`, runs `npm ci`, and starts `npm start`. Set these secret or environment values in Render:

- `DATABASE_URL`: the TiDB Cloud connection string from the Connect dialog.
- `ADMIN_EMAIL`: the primary administrator email.
- `ADMIN_PASSWORD`: a long unique primary password.
- `SESSION_SECRET`: a random value of at least 32 characters.
- `UPI_ID`: optional initial UPI ID; it can also be changed in the admin panel.
- `UPI_NAME`: optional display name, defaulting to `AVIRA`.

The Render blueprint deliberately contains no disk block, `DATA_FILE`, or `REPORT_DIR`.

## Verification

Run the static checks with:

```bash
npm run check
```

With `DATABASE_URL` set to a reachable TiDB database, start the app and verify:

```bash
curl http://localhost:3000/api/health
```

Then test the complete workflow in the admin panel: upload a PDF under 5 MB, open the generated customer link and confirm download returns HTTP 402, submit a UTR, mark the report paid in the admin panel, and download the exact PDF. A live TiDB credential is required for runtime database and end-to-end validation; static checks do not attempt to connect to a database.
