import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { parse as parseCookieHeader } from "cookie";
import { and, eq } from "drizzle-orm";
import { SignJWT, jwtVerify } from "jose";
import type { Request, Response } from "express";
import { adminTotpFactors, users } from "../drizzle/schema";
import { getDb } from "./db";
import { consumePolicyAllowance } from "./submissionLimit";
import { sdk } from "./_core/sdk";
import { getSessionCookieOptions } from "./_core/cookies";
import { COOKIE_NAME, SESSION_TTL_MS } from "@shared/const";

export const ADMIN_MFA_CHALLENGE_COOKIE = "avira_admin_mfa_challenge";
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const ENROLLMENT_TTL_MS = 15 * 60 * 1000;
const TOTP_STEP_SECONDS = 30;

function signingKey(): Uint8Array {
  const value = process.env.AVIRA_SESSION_SECRET ?? "";
  if (value.length < 32) throw new Error("AVIRA_SESSION_SECRET is not configured");
  return new TextEncoder().encode(value);
}

function encryptionKey(): Buffer {
  const value = process.env.ADMIN_2FA_ENCRYPTION_KEY ?? "";
  if (!/^[a-fA-F0-9]{64}$/.test(value)) throw new Error("ADMIN_2FA_ENCRYPTION_KEY must be 64 hexadecimal characters");
  return Buffer.from(value, "hex");
}

export function base32Encode(bytes: Buffer): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0, output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { output += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(value: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, buffer = 0;
  const output: number[] = [];
  for (const char of value.replace(/=+$/g, "").toUpperCase()) {
    const digit = alphabet.indexOf(char);
    if (digit < 0) throw new Error("Invalid TOTP secret");
    buffer = (buffer << 5) | digit;
    bits += 5;
    if (bits >= 8) { output.push((buffer >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(output);
}

function encryptSecret(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
}

function decryptSecret(ciphertext: string): string {
  const [version, ivText, tagText, dataText] = ciphertext.split(".");
  if (version !== "v1" || !ivText || !tagText || !dataText) throw new Error("Invalid encrypted TOTP secret");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataText, "base64url")), decipher.final()]).toString("utf8");
}

function totpAtCounter(secret: string, counter: number): string {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", base32Decode(secret)).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24) | ((digest[offset + 1] & 0xff) << 16) | ((digest[offset + 2] & 0xff) << 8) | (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

export function verifyTotpCode(secret: string, supplied: string, nowMs = Date.now(), lastCounter = -1): number | null {
  if (!/^\d{6}$/.test(supplied)) return null;
  const current = Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
  for (const counter of [current - 1, current, current + 1]) {
    if (counter <= lastCounter || counter < 0) continue;
    const expected = Buffer.from(totpAtCounter(secret, counter));
    const actual = Buffer.from(supplied);
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) return counter;
  }
  return null;
}

function requestIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || "unknown").slice(0, 120);
}

async function createChallengeCookie(userId: number, req: Request, res: Response): Promise<void> {
  const token = await new SignJWT({ userId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer("AVIRA")
    .setAudience("AVIRA-admin-mfa-challenge")
    .setIssuedAt()
    .setExpirationTime(Math.floor((Date.now() + CHALLENGE_TTL_MS) / 1000))
    .sign(signingKey());
  res.cookie(ADMIN_MFA_CHALLENGE_COOKIE, token, { ...getSessionCookieOptions(req), sameSite: "strict", maxAge: CHALLENGE_TTL_MS });
}

async function readChallenge(req: Request): Promise<number | null> {
  const cookies = req.headers.cookie ? parseCookieHeader(req.headers.cookie) : {};
  const token = cookies[ADMIN_MFA_CHALLENGE_COOKIE];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, signingKey(), { algorithms: ["HS256"], issuer: "AVIRA", audience: "AVIRA-admin-mfa-challenge" });
    return typeof payload.userId === "number" && Number.isSafeInteger(payload.userId) && payload.userId > 0 ? payload.userId : null;
  } catch { return null; }
}

export async function beginAdminMfaChallenge(user: { id: number; email: string | null }, req: Request, res: Response): Promise<{ mfaRequired: true; setupRequired: boolean; setupSecret?: string; otpauthUrl?: string }> {
  let db;
  try { db = await getDb(); encryptionKey(); }
  catch { throw new Error("Administrator second-factor setup is unavailable."); }
  if (!db) throw new Error("Administrator second-factor setup is unavailable.");
  const [existing] = await db.select().from(adminTotpFactors).where(eq(adminTotpFactors.userId, user.id)).limit(1);
  let secret: string | undefined;
  const now = new Date();
  if (!existing?.enabledAt) {
    if (!existing || !existing.pendingExpiresAt || existing.pendingExpiresAt.getTime() <= now.getTime()) {
      secret = base32Encode(randomBytes(20));
      const values = { userId: user.id, secretCiphertext: encryptSecret(secret), enabledAt: null, pendingExpiresAt: new Date(now.getTime() + ENROLLMENT_TTL_MS), lastCounter: -1 };
      await db.insert(adminTotpFactors).values(values).onDuplicateKeyUpdate({ set: { secretCiphertext: values.secretCiphertext, enabledAt: null, pendingExpiresAt: values.pendingExpiresAt, lastCounter: -1 } });
    } else {
      secret = decryptSecret(existing.secretCiphertext);
    }
  }
  await createChallengeCookie(user.id, req, res);
  if (!secret) return { mfaRequired: true, setupRequired: false };
  const account = encodeURIComponent(user.email || `admin-${user.id}`);
  const issuer = encodeURIComponent("AVIRA");
  return { mfaRequired: true, setupRequired: true, setupSecret: secret, otpauthUrl: `otpauth://totp/${issuer}:${account}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30` };
}

export async function verifyAdminMfaChallenge(input: { code: string }, req: Request, res: Response): Promise<{ success: true }> {
  const userId = await readChallenge(req);
  if (!userId) throw new Error("Administrator sign-in challenge expired. Enter your password again.");
  let limited = false;
  try {
    const [byUser, byIp] = await Promise.all([
      consumePolicyAllowance(`admin-mfa-user:${userId}`, 10 * 60_000, 5),
      consumePolicyAllowance(`admin-mfa-ip:${requestIp(req)}`, 10 * 60_000, 20),
    ]);
    limited = !byUser || !byIp;
  } catch { throw new Error("Administrator sign-in is temporarily unavailable."); }
  if (limited) throw new Error("Too many verification attempts. Enter your password again later.");
  const db = await getDb();
  if (!db) throw new Error("Administrator sign-in is temporarily unavailable.");
  const now = new Date();
  const result = await db.transaction(async tx => {
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1).for("update");
    const [factor] = await tx.select().from(adminTotpFactors).where(eq(adminTotpFactors.userId, userId)).limit(1).for("update");
    if (!user || user.role !== "admin" || !user.emailVerifiedAt || !factor) return null;
    if (!factor.enabledAt && (!factor.pendingExpiresAt || factor.pendingExpiresAt.getTime() <= now.getTime())) return null;
    let secret: string;
    try { secret = decryptSecret(factor.secretCiphertext); } catch { return null; }
    let counter: number | null;
    try { counter = verifyTotpCode(secret, input.code, now.getTime(), factor.lastCounter); } catch { return null; }
    if (counter === null) return null;
    await tx.update(adminTotpFactors).set({ enabledAt: factor.enabledAt ?? now, pendingExpiresAt: null, lastCounter: counter }).where(eq(adminTotpFactors.id, factor.id));
    await tx.update(users).set({ lastSignedIn: now }).where(eq(users.id, user.id));
    return user;
  });
  if (!result) throw new Error("The verification code is invalid or expired.");
  const sessionToken = await sdk.createSessionToken(result.openId, { name: result.name ?? "", sessionVersion: result.sessionVersion, adminMfaVerified: true });
  res.cookie(COOKIE_NAME, sessionToken, { ...getSessionCookieOptions(req), maxAge: SESSION_TTL_MS });
  res.clearCookie(ADMIN_MFA_CHALLENGE_COOKIE, { ...getSessionCookieOptions(req), sameSite: "strict", maxAge: -1 });
  return { success: true };
}
