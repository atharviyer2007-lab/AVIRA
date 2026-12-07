import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { Request, Response } from "express";
import { emailLoginCodes, users } from "../drizzle/schema";
import { getDb } from "./db";
import { consumePolicyAllowance } from "./submissionLimit";
import { assertPasswordAuthEnabled, normalizeEmail } from "./passwordAuth";
import { sendSharedEmail } from "./email";
import { sdk } from "./_core/sdk";
import { getSessionCookieOptions } from "./_core/cookies";
import { COOKIE_NAME, SESSION_TTL_MS } from "@shared/const";

const CODE_TTL_MS = 10 * 60 * 1000;
const INVALID_CODE = "The sign-in code is invalid or expired.";

function codeHash(email: string, code: string): string {
  const key = process.env.AVIRA_SESSION_SECRET ?? "";
  if (key.length < 32) throw new Error("AVIRA_SESSION_SECRET is not configured");
  return createHmac("sha256", key).update(`email-code\0${email}\0${code}`).digest("hex");
}

function sameHash(left: string, right: string): boolean {
  const a = Buffer.from(left, "hex"), b = Buffer.from(right, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function evaluateEmailCodeAttempt(input: { storedHash: string; suppliedHash: string; attempts: number; expiresAtMs: number; nowMs: number; alreadyUsed?: boolean }): { valid: boolean; attempts: number; used: boolean; reason?: "used" | "expired" | "attempts_exhausted" | "wrong_code" } {
  if (input.alreadyUsed) return { valid: false, attempts: input.attempts, used: true, reason: "used" };
  if (input.expiresAtMs <= input.nowMs) return { valid: false, attempts: input.attempts, used: true, reason: "expired" };
  if (input.attempts >= 5) return { valid: false, attempts: input.attempts, used: true, reason: "attempts_exhausted" };
  if (sameHash(input.storedHash, input.suppliedHash)) return { valid: true, attempts: input.attempts, used: true };
  const attempts = input.attempts + 1;
  return { valid: false, attempts, used: attempts >= 5, reason: "wrong_code" };
}

function clientIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || "unknown").slice(0, 120);
}

async function allowed(subject: string, windowMs: number, max: number): Promise<boolean> {
  try { return await consumePolicyAllowance(subject, windowMs, max); }
  catch { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Sign-in is temporarily unavailable." }); }
}

export async function requestEmailLoginCode(emailInput: string, req: Request): Promise<{ accepted: true }> {
  assertPasswordAuthEnabled();
  const email = normalizeEmail(emailInput);
  const ip = clientIp(req);
  const limitChecks = await Promise.all([
    allowed(`email-code-request-email-minute:${email}`, 60_000, 1),
    allowed(`email-code-request-email-hour:${email}`, 60 * 60_000, 5),
    allowed(`email-code-request-ip-minute:${ip}`, 60_000, 15),
    allowed(`email-code-request-ip-hour:${ip}`, 60 * 60_000, 100),
  ]);
  if (limitChecks.some(value => !value)) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many attempts. Please try again later." });

  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Sign-in is temporarily unavailable." });
  const [user] = await db.select().from(users).where(eq(users.emailCanonical, email)).limit(1);
  // Return the same result for unknown, unverified, staff, and administrator accounts.
  if (!user || user.role !== "user" || !user.emailVerifiedAt || !user.email) return { accepted: true };
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const now = new Date();
  try {
    await db.transaction(async tx => {
      await tx.update(emailLoginCodes).set({ usedAt: now }).where(and(eq(emailLoginCodes.userId, user.id), isNull(emailLoginCodes.usedAt)));
      await tx.insert(emailLoginCodes).values({ userId: user.id, codeHash: codeHash(email, code), attempts: 0, expiresAt: new Date(now.getTime() + CODE_TTL_MS) });
    });
  } catch {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Sign-in is temporarily unavailable." });
  }
  await sendSharedEmail({ kind: "login_code", to: user.email, code });
  return { accepted: true };
}

export async function verifyEmailLoginCode(input: { email: string; code: string }, req: Request, res: Response): Promise<{ success: true }> {
  assertPasswordAuthEnabled();
  const email = normalizeEmail(input.email);
  if (!/^\d{6}$/.test(input.code)) throw new TRPCError({ code: "UNAUTHORIZED", message: INVALID_CODE });
  const ip = clientIp(req);
  const limitChecks = await Promise.all([
    allowed(`email-code-verify-email:${email}`, 10 * 60_000, 10),
    allowed(`email-code-verify-ip:${ip}`, 10 * 60_000, 20),
  ]);
  if (limitChecks.some(value => !value)) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many attempts. Please try again later." });
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Sign-in is temporarily unavailable." });
  const now = new Date();
  const result = await db.transaction(async tx => {
    const [user] = await tx.select().from(users).where(eq(users.emailCanonical, email)).limit(1).for("update");
    if (!user || user.role !== "user" || !user.emailVerifiedAt) return null;
    const [row] = await tx.select().from(emailLoginCodes).where(and(eq(emailLoginCodes.userId, user.id), isNull(emailLoginCodes.usedAt))).orderBy(desc(emailLoginCodes.createdAt)).limit(1).for("update");
    if (!row) return null;
    const check = evaluateEmailCodeAttempt({ storedHash: row.codeHash, suppliedHash: codeHash(email, input.code), attempts: row.attempts, expiresAtMs: row.expiresAt.getTime(), nowMs: now.getTime() });
    if (!check.valid) {
      await tx.update(emailLoginCodes).set({ attempts: check.attempts, usedAt: check.used ? now : null }).where(eq(emailLoginCodes.id, row.id));
      return null;
    }
    await tx.update(emailLoginCodes).set({ usedAt: now }).where(eq(emailLoginCodes.id, row.id));
    await tx.update(users).set({ lastSignedIn: now }).where(eq(users.id, user.id));
    return user;
  });
  if (!result) throw new TRPCError({ code: "UNAUTHORIZED", message: INVALID_CODE });
  const token = await sdk.createSessionToken(result.openId, { name: result.name ?? "", sessionVersion: result.sessionVersion });
  res.cookie(COOKIE_NAME, token, { ...getSessionCookieOptions(req), maxAge: SESSION_TTL_MS });
  return { success: true };
}
