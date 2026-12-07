import { OAuth2Client } from "google-auth-library";
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { Request, Response } from "express";
import { users } from "../drizzle/schema";
import { getDb } from "./db";
import { consumePolicyAllowance } from "./submissionLimit";
import { normalizeEmail } from "./passwordAuth";
import { sdk } from "./_core/sdk";
import { getSessionCookieOptions } from "./_core/cookies";
import { COOKIE_NAME, SESSION_TTL_MS } from "@shared/const";

export type GoogleIdentityPayload = {
  aud?: string | string[];
  iss?: string;
  exp?: number;
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
};

export type GoogleTokenVerifier = (credential: string, clientId: string) => Promise<GoogleIdentityPayload>;

const googleVerifier: GoogleTokenVerifier = async (credential, clientId) => {
  const client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
  return ticket.getPayload() ?? {};
};

export async function verifyGoogleIdToken(credential: string, options: { clientId?: string; verifier?: GoogleTokenVerifier; nowSeconds?: number } = {}) {
  const clientId = options.clientId ?? process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  if (!clientId) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Google sign-in is not configured." });
  let payload: GoogleIdentityPayload;
  try { payload = await (options.verifier ?? googleVerifier)(credential, clientId); }
  catch { throw new TRPCError({ code: "UNAUTHORIZED", message: "Google sign-in could not be verified." }); }
  const audMatches = typeof payload.aud === "string" ? payload.aud === clientId : Array.isArray(payload.aud) && payload.aud.includes(clientId);
  const validIssuer = payload.iss === "accounts.google.com" || payload.iss === "https://accounts.google.com";
  const expiryValid = Number.isFinite(payload.exp) && Number(payload.exp) > (options.nowSeconds ?? Math.floor(Date.now() / 1000));
  if (!audMatches || !validIssuer || !expiryValid || payload.email_verified !== true || typeof payload.sub !== "string" || !payload.sub || typeof payload.email !== "string") {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Google sign-in could not be verified." });
  }
  return { sub: payload.sub, email: normalizeEmail(payload.email), name: typeof payload.name === "string" ? payload.name.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 160) : "" };
}

export async function loginWithGoogle(credential: string, req: Request, res: Response, verifier?: GoogleTokenVerifier): Promise<{ success: true }> {
  const ip = (req.ip || req.socket.remoteAddress || "unknown").slice(0, 120);
  try {
    const [perMinute, perHour] = await Promise.all([
      consumePolicyAllowance(`google-login-ip-minute:${ip}`, 60_000, 10),
      consumePolicyAllowance(`google-login-ip-hour:${ip}`, 60 * 60_000, 40),
    ]);
    if (!perMinute || !perHour) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many attempts. Please try again later." });
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Sign-in is temporarily unavailable." });
  }
  const identity = await verifyGoogleIdToken(credential, { verifier });
  const openId = `google_${identity.sub}`;
  if (openId.length > 64) throw new TRPCError({ code: "UNAUTHORIZED", message: "Google sign-in could not be verified." });
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Sign-in is temporarily unavailable." });
  let [user] = await db.select().from(users).where(eq(users.emailCanonical, identity.email)).limit(1);
  if (user) {
    // Administrator accounts never sign in through the customer Google flow.
    if (user.role !== "user") {
      throw new TRPCError({ code: "UNAUTHORIZED", message: "Use the sign-in method already linked to this account." });
    }
    const now = new Date();
    if (user.openId === openId && user.loginMethod === "google") {
      await db.update(users).set({ lastSignedIn: now }).where(eq(users.id, user.id));
      user = { ...user, lastSignedIn: now };
    } else if (user.loginMethod === "google") {
      // Same email but a different Google subject: refuse rather than hand the account to another Google identity.
      throw new TRPCError({ code: "UNAUTHORIZED", message: "Use the sign-in method already linked to this account." });
    } else {
      // Existing password/email account: Google has verified this mailbox, so link it. The old password and every
      // older session are revoked, because the password may have been set by someone who never owned the mailbox.
      const nextVersion = user.sessionVersion + 1;
      await db.update(users).set({ openId, loginMethod: "google", emailVerifiedAt: user.emailVerifiedAt ?? now, passwordHash: null, passwordUpdatedAt: null, sessionVersion: nextVersion, lastSignedIn: now, name: user.name || identity.name || null }).where(eq(users.id, user.id));
      user = { ...user, openId, loginMethod: "google", passwordHash: null, sessionVersion: nextVersion, lastSignedIn: now };
    }
  } else {
    const now = new Date();
    try {
      const [created] = await db.insert(users).values({ openId, name: identity.name || null, email: identity.email, emailCanonical: identity.email, emailVerifiedAt: now, loginMethod: "google", lastSignedIn: now }).$returningId();
      [user] = await db.select().from(users).where(eq(users.id, created.id)).limit(1);
    } catch {
      [user] = await db.select().from(users).where(eq(users.emailCanonical, identity.email)).limit(1);
      if (!user || user.role !== "user" || user.openId !== openId || user.loginMethod !== "google") {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Use the sign-in method already linked to this account." });
      }
    }
  }
  if (!user || user.role !== "user") throw new TRPCError({ code: "UNAUTHORIZED", message: "Google sign-in could not be verified." });
  const token = await sdk.createSessionToken(user.openId, { name: user.name ?? "", sessionVersion: user.sessionVersion });
  res.cookie(COOKIE_NAME, token, { ...getSessionCookieOptions(req), maxAge: SESSION_TTL_MS });
  return { success: true };
}
