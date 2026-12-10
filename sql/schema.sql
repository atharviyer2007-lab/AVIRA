-- AVIRA TiDB Cloud schema. The application also runs these CREATE TABLE statements on startup.
-- All application values are written through parameterized mysql2 queries.

CREATE TABLE IF NOT EXISTS app_users (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  email VARCHAR(320) NOT NULL UNIQUE,
  status VARCHAR(20) NOT NULL DEFAULT 'invited',
  created_at DATETIME(3) NOT NULL
);

CREATE TABLE IF NOT EXISTS app_admins (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  email VARCHAR(320) NOT NULL UNIQUE,
  role VARCHAR(20) NOT NULL DEFAULT 'manager',
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  password_hash VARCHAR(220) NOT NULL,
  created_at DATETIME(3) NOT NULL
);

CREATE TABLE IF NOT EXISTS app_payments (
  id VARCHAR(36) PRIMARY KEY,
  payer_name VARCHAR(160) NOT NULL,
  payer_email VARCHAR(320) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  reference VARCHAR(120) NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  INDEX payments_status_idx (status)
);

CREATE TABLE IF NOT EXISTS app_reports (
  id VARCHAR(36) PRIMARY KEY,
  customer_name VARCHAR(160) NOT NULL,
  customer_email VARCHAR(320) NOT NULL,
  title VARCHAR(160) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  filename VARCHAR(180) NOT NULL,
  report_pdf LONGBLOB NOT NULL,
  access_token VARCHAR(128) NOT NULL,
  access_token_hash CHAR(64) NOT NULL UNIQUE,
  payment_status VARCHAR(20) NOT NULL DEFAULT 'pending',
  report_status VARCHAR(20) NOT NULL DEFAULT 'locked',
  utr VARCHAR(120) NOT NULL DEFAULT '',
  file_size INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL,
  paid_at DATETIME(3) NULL,
  INDEX reports_payment_idx (payment_status),
  INDEX reports_token_idx (access_token_hash)
);

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value VARCHAR(320) NOT NULL
);

CREATE TABLE IF NOT EXISTS app_audit_log (
  id VARCHAR(36) PRIMARY KEY,
  action VARCHAR(80) NOT NULL,
  email VARCHAR(320) NOT NULL,
  ip VARCHAR(120) NOT NULL,
  details VARCHAR(320) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  INDEX audit_created_idx (created_at)
);
