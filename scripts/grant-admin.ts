import "dotenv/config";
import mysql from "mysql2/promise";
import { resolveAdminTargetId } from "./adminGrantTarget";

async function main() {
  const supplied = process.argv[2]?.trim();
  if (!supplied || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supplied)) {
    throw new Error("Usage: pnpm admin:grant -- verified-account@example.com");
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  const pool = mysql.createPool(process.env.DATABASE_URL);
  try {
    const [rows] = await pool.execute("SELECT id, emailVerifiedAt FROM users WHERE BINARY email = BINARY ? LIMIT 2", [supplied]);
    const targetId = resolveAdminTargetId(rows as Array<{ id: number; emailVerifiedAt: Date | string | null }>);
    const [result] = await pool.execute("UPDATE users SET role = 'admin' WHERE id = ?", [targetId]);
    if ((result as { affectedRows?: number }).affectedRows !== 1) throw new Error("The target account changed before promotion; no success was confirmed.");
    console.log("Administrator role assigned to one existing account. No account was created and no other user was changed.");
  } finally {
    await pool.end();
  }
}

main().catch(error => { console.error("Admin promotion not completed:", error instanceof Error ? error.message : "unknown error"); process.exitCode = 1; });
