import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { authTokens, users } from "../drizzle/schema";
import { getDb } from "./db";
import { consumeSubmissionAllowance } from "./submissionLimit";
import { isFeatureEnabled } from "./_core/featureFlags";
import { getSessionCookieOptions } from "./_core/cookies";
import { sdk } from "./_core/sdk";
import { sendSharedEmail } from "./email";
import { beginAdminMfaChallenge } from "./adminMfa";
import { COOKIE_NAME, SESSION_TTL_MS } from "@shared/const";
import type { Request, Response } from "express";

function scrypt(password: string, salt: Buffer, keyLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, { N: 16_384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 }, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey as Buffer);
    });
  });
}
const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_LENGTH = 128;
const TOKEN_TTL_MS = 60 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;
const GENERIC_AUTH_ERROR = "Email or password is incorrect.";

export type PasswordEmailMessage = {
  kind: "verify_email" | "password_reset";
  to: string;
  token: string;
  origin: string;
};

function authUnavailable(): never {
  throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Email/password sign-in is not enabled yet." });
}

export function assertPasswordAuthEnabled(env: NodeJS.ProcessEnv = process.env): void {
  if (!isFeatureEnabled("PASSWORD_AUTH_ENABLED", env)) authUnavailable();
}

/**
 * Email verification is required unless EMAIL_VERIFICATION_REQUIRED is explicitly false/0/off/no.
 * When it is off, new password accounts are marked verified immediately and no email is sent.
 * That is meant for demos and free-tier deployments that have no verified sending domain.
 */
export function isEmailVerificationRequired(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env.EMAIL_VERIFICATION_REQUIRED?.trim().toLowerCase();
  return !(value === "false" || value === "0" || value === "off" || value === "no");
}

export function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(normalized) || normalized.length > 320) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid email address." });
  return normalized;
}

export function validatePassword(password: string): void {
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Password must be between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters.` });
  }
}

export async function hashPassword(password: string): Promise<string> {
  validatePassword(password);
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

export async function verifyPassword(password: string, encoded: string | null | undefined): Promise<boolean> {
  if (!encoded) return false;
  const [algorithm, saltText, hashText] = encoded.split("$");
  if (algorithm !== "scrypt" || !saltText || !hashText) return false;
  try {
    const salt = Buffer.from(saltText, "base64url");
    const expected = Buffer.from(hashText, "base64url");
    const actual = await scrypt(password, salt, expected.length);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function newToken(): string {
  return randomBytes(32).toString("base64url");
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function requestSubject(req: Request, email: string, action: string): string {
  const ip = (req.ip || req.socket.remoteAddress || "unknown").slice(0, 120);
  return `password:${action}:${email}:${ip}`;
}

async function requireAllowance(req: Request, email: string, action: string): Promise<void> {
  try {
    if (!await consumeSubmissionAllowance(requestSubject(req, email, action))) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many attempts. Please try again later." });
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Sign-in is temporarily unavailable." });
  }
}

function origin(): string {
  const value = process.env.PUBLIC_APP_ORIGIN?.trim().replace(/\/$/, "");
  if (!value || !/^https:\/\//i.test(value)) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Password email delivery is not configured." });
  return value;
}

async function sendPasswordEmail(message: PasswordEmailMessage): Promise<void> {
  try {
    const result = await sendSharedEmail({ ...message });
    if (!result.accepted) throw new Error("Email delivery failed.");
  } catch {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "We could not send the email right now. Please try again later." });
  }
}

export async function registerPasswordUser(input: { email: string; password: string; name: string }, req: Request): Promise<{ accepted: true; autoVerified?: true }> {
  assertPasswordAuthEnabled();
  const email = normalizeEmail(input.email);
  validatePassword(input.password);
  const name = input.name.trim();
  if (name.length < 2 || name.length > 160) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter your name." });
  await requireAllowance(req, email, "register");
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Sign-in is temporarily unavailable." });
  const passwordHash = await hashPassword(input.password);
  const token = newToken();
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);
  const verificationRequired = isEmailVerificationRequired();
  // Resolve the origin before creating anything so a configuration problem cannot leave a half-created account.
  const appOrigin = verificationRequired ? origin() : "";

  let createdUserId: number | null = null;
  try {
    await db.transaction(async tx => {
      const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.emailCanonical, email)).limit(1);
      if (existing) throw new TRPCError({ code: "BAD_REQUEST", message: "If this email can be registered, a verification message will be sent." });
      const openId = `email_${randomBytes(24).toString("hex")}`;
      const now = new Date();
      const [created] = await tx.insert(users).values({ openId, name, email, emailCanonical: email, passwordHash, loginMethod: "password", passwordUpdatedAt: now, ...(verificationRequired ? {} : { emailVerifiedAt: now }) }).$returningId();
      createdUserId = created.id;
      if (verificationRequired) await tx.insert(authTokens).values({ userId: created.id, type: "email_verification", tokenHash: tokenHash(token), expiresAt });
    });
    if (!verificationRequired) return { accepted: true, autoVerified: true };
    await sendPasswordEmail({ kind: "verify_email", to: email, token, origin: appOrigin });
    return { accepted: true };
  } catch (error) {
    // If the verification email could not be sent, remove the unverified account so the person can retry
    // with the same address instead of being locked out by a row they can never verify.
    if (createdUserId !== null) {
      try { await db.delete(users).where(and(eq(users.id, createdUserId), isNull(users.emailVerifiedAt))); } catch { /* best effort */ }
    }
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Sign-up is temporarily unavailable. Please try again later." });
  }
}

export async function loginWithPassword(input: { email: string; password: string }, req: Request, res: Response): Promise<{ success: true }> {
  assertPasswordAuthEnabled();
  const email = normalizeEmail(input.email);
  await requireAllowance(req, email, "login");
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Sign-in is temporarily unavailable." });
  const [user] = await db.select().from(users).where(eq(users.emailCanonical, email)).limit(1);
  if (!user || user.role !== "user" || !user.passwordHash || !user.emailVerifiedAt || !await verifyPassword(input.password, user.passwordHash)) throw new TRPCError({ code: "UNAUTHORIZED", message: GENERIC_AUTH_ERROR });
  await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, user.id));
  const sessionToken = await sdk.createSessionToken(user.openId, { name: user.name ?? "", sessionVersion: user.sessionVersion });
  res.cookie(COOKIE_NAME, sessionToken, { ...getSessionCookieOptions(req), maxAge: SESSION_TTL_MS });
  return { success: true };
}

/** Public customers use loginWithPassword; this path refuses non-admin roles. */
export async function loginAdminWithPassword(input: { email: string; password: string }, req: Request, res: Response): Promise<{ mfaRequired: true; setupRequired: boolean; setupSecret?: string; otpauthUrl?: string }> {
  assertPasswordAuthEnabled();
  const email = normalizeEmail(input.email);
  await requireAllowance(req, email, "admin-login");
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Administrator sign-in is temporarily unavailable." });
  const [user] = await db.select().from(users).where(eq(users.emailCanonical, email)).limit(1);
  if (!user || user.role !== "admin" || !user.passwordHash || !user.emailVerifiedAt || !await verifyPassword(input.password, user.passwordHash)) throw new TRPCError({ code: "UNAUTHORIZED", message: GENERIC_AUTH_ERROR });
  return beginAdminMfaChallenge({ id: user.id, email: user.email }, req, res);
}


export async function verifyPasswordEmail(token: string): Promise<{ verified: true }> {
  assertPasswordAuthEnabled();
  if (!/^[A-Za-z0-9_-]{30,100}$/.test(token)) throw new TRPCError({ code: "BAD_REQUEST", message: "This verification link is invalid or expired." });
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Verification is temporarily unavailable." });
  const hash = tokenHash(token);
  const now = new Date();
  await db.transaction(async tx => {
    const [row] = await tx.select().from(authTokens).where(and(eq(authTokens.tokenHash, hash), eq(authTokens.type, "email_verification"), isNull(authTokens.usedAt), gt(authTokens.expiresAt, now))).limit(1).for("update");
    if (!row) throw new TRPCError({ code: "BAD_REQUEST", message: "This verification link is invalid or expired." });
    await tx.update(authTokens).set({ usedAt: now }).where(eq(authTokens.id, row.id));
    await tx.update(users).set({ emailVerifiedAt: now }).where(eq(users.id, row.userId));
  });
  return { verified: true };
}

export async function requestPasswordReset(emailInput: string, req: Request): Promise<{ accepted: true }> {
  assertPasswordAuthEnabled();
  const email = normalizeEmail(emailInput);
  await requireAllowance(req, email, "reset");
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Password reset is temporarily unavailable." });
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.emailCanonical, email)).limit(1);
  if (!user) return { accepted: true };
  const token = newToken();
  await db.update(authTokens).set({ usedAt: new Date() }).where(and(eq(authTokens.userId, user.id), eq(authTokens.type, "password_reset"), isNull(authTokens.usedAt)));
  await db.insert(authTokens).values({ userId: user.id, type: "password_reset", tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) });
  await sendPasswordEmail({ kind: "password_reset", to: email, token, origin: origin() });
  return { accepted: true };
}

export async function resetPassword(token: string, password: string): Promise<{ reset: true }> {
  assertPasswordAuthEnabled();
  validatePassword(password);
  if (!/^[A-Za-z0-9_-]{30,100}$/.test(token)) throw new TRPCError({ code: "BAD_REQUEST", message: "This reset link is invalid or expired." });
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Password reset is temporarily unavailable." });
  const hash = await hashPassword(password);
  const now = new Date();
  await db.transaction(async tx => {
    const [row] = await tx.select().from(authTokens).where(and(eq(authTokens.tokenHash, tokenHash(token)), eq(authTokens.type, "password_reset"), isNull(authTokens.usedAt), gt(authTokens.expiresAt, now))).limit(1).for("update");
    if (!row) throw new TRPCError({ code: "BAD_REQUEST", message: "This reset link is invalid or expired." });
    await tx.update(authTokens).set({ usedAt: now }).where(eq(authTokens.id, row.id));
    await tx.update(users).set({ passwordHash: hash, passwordUpdatedAt: now, sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, row.userId));
  });
  return { reset: true };
}
