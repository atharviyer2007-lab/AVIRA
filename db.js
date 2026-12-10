import mysql from "mysql2/promise";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const url = new URL(process.env.DATABASE_URL);
const pool = mysql.createPool({
  host: url.hostname,
  port: Number(url.port || 4000),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: decodeURIComponent(url.pathname.replace(/^\//, "")) || "test",
  ssl: { minVersion: "TLSv1.2" },
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 5),
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  charset: "utf8mb4",
});

export async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}
export async function one(sql, params = []) { const rows = await query(sql, params); return rows[0] || null; }
export async function exec(sql, params = []) { const [result] = await pool.execute(sql, params); return result; }
export async function transaction(work) { const connection = await pool.getConnection(); try { await connection.beginTransaction(); const result = await work({ query: async (sql, params = []) => (await connection.execute(sql, params))[0], exec: async (sql, params = []) => (await connection.execute(sql, params))[0] }); await connection.commit(); return result; } catch (error) { await connection.rollback(); throw error; } finally { connection.release(); } }

export async function initDb() {
  await exec(`CREATE TABLE IF NOT EXISTS app_users (id VARCHAR(36) PRIMARY KEY, name VARCHAR(160) NOT NULL, email VARCHAR(320) NOT NULL UNIQUE, status VARCHAR(20) NOT NULL DEFAULT 'invited', created_at DATETIME(3) NOT NULL)`);
  await exec(`CREATE TABLE IF NOT EXISTS app_admins (id VARCHAR(36) PRIMARY KEY, name VARCHAR(160) NOT NULL, email VARCHAR(320) NOT NULL UNIQUE, role VARCHAR(20) NOT NULL DEFAULT 'manager', status VARCHAR(20) NOT NULL DEFAULT 'active', password_hash VARCHAR(220) NOT NULL, created_at DATETIME(3) NOT NULL)`);
  await exec(`CREATE TABLE IF NOT EXISTS app_payments (id VARCHAR(36) PRIMARY KEY, payer_name VARCHAR(160) NOT NULL, payer_email VARCHAR(320) NOT NULL, amount DECIMAL(12,2) NOT NULL, reference VARCHAR(120) NOT NULL DEFAULT '', status VARCHAR(20) NOT NULL DEFAULT 'pending', created_at DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL, INDEX payments_status_idx (status))`);
  await exec(`CREATE TABLE IF NOT EXISTS app_reports (id VARCHAR(36) PRIMARY KEY, customer_name VARCHAR(160) NOT NULL, customer_email VARCHAR(320) NOT NULL, title VARCHAR(160) NOT NULL, amount DECIMAL(12,2) NOT NULL, filename VARCHAR(180) NOT NULL, report_pdf LONGBLOB NOT NULL, access_token VARCHAR(128) NOT NULL, access_token_hash CHAR(64) NOT NULL UNIQUE, payment_status VARCHAR(20) NOT NULL DEFAULT 'pending', report_status VARCHAR(20) NOT NULL DEFAULT 'locked', utr VARCHAR(120) NOT NULL DEFAULT '', file_size INT UNSIGNED NOT NULL, created_at DATETIME(3) NOT NULL, paid_at DATETIME(3) NULL, INDEX reports_payment_idx (payment_status), INDEX reports_token_idx (access_token_hash))`);
  try { await exec("ALTER TABLE app_reports ADD COLUMN access_token VARCHAR(128) NULL"); } catch (error) { if (!String(error?.code || "").includes("DUPLICATE") && error?.code !== "ER_DUP_FIELDNAME") throw error; }
  await exec(`CREATE TABLE IF NOT EXISTS app_settings (setting_key VARCHAR(80) PRIMARY KEY, setting_value VARCHAR(320) NOT NULL)`);
  await exec(`CREATE TABLE IF NOT EXISTS app_audit_log (id VARCHAR(36) PRIMARY KEY, action VARCHAR(80) NOT NULL, email VARCHAR(320) NOT NULL, ip VARCHAR(120) NOT NULL, details VARCHAR(320) NOT NULL DEFAULT '', created_at DATETIME(3) NOT NULL, INDEX audit_created_idx (created_at))`);
  await exec("SELECT 1");
}
export async function closeDb() { await pool.end(); }
