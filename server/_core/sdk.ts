import { COOKIE_NAME, SESSION_TTL_MS } from "@shared/const";
import { ForbiddenError } from "@shared/_core/errors";
import { parse as parseCookieHeader } from "cookie";
import type { Request } from "express";
import { SignJWT, jwtVerify } from "jose";
import type { User } from "../../drizzle/schema";
import * as db from "../db";
import { ENV } from "./env";
import { logger } from "./logger";

export type SessionPayload = {
  openId: string;
  name: string;
  sessionVersion?: number;
};

export function sessionVersionMatches(tokenVersion: unknown, currentVersion: number): boolean {
  return Number.isSafeInteger(tokenVersion) && tokenVersion === currentVersion;
}

function sessionKey(): Uint8Array {
  const secret = ENV.sessionSecret;
  if (secret.length < 32) throw new Error("AVIRA_SESSION_SECRET is missing or too short");
  return new TextEncoder().encode(secret);
}

function requireAudience(): string {
  const audience = ENV.sessionAudience.trim();
  if (!audience) throw new Error("AVIRA_SESSION_AUDIENCE is not configured");
  return audience;
}

class AviraSessionAuth {
  async createSessionToken(openId: string, options: { expiresInMs?: number; name?: string; sessionVersion?: number } = {}): Promise<string> {
    return this.signSession({ openId, name: options.name ?? "", sessionVersion: options.sessionVersion }, options);
  }

  async signSession(payload: SessionPayload, options: { expiresInMs?: number } = {}): Promise<string> {
    const expiresAt = Math.floor((Date.now() + (options.expiresInMs ?? SESSION_TTL_MS)) / 1000);
    const claims: Record<string, string | number> = { openId: payload.openId, name: payload.name };
    if (Number.isSafeInteger(payload.sessionVersion) && (payload.sessionVersion ?? 0) > 0) claims.sessionVersion = payload.sessionVersion!;
    return new SignJWT(claims)
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer("AVIRA")
      .setAudience(requireAudience())
      .setIssuedAt()
      .setExpirationTime(expiresAt)
      .sign(sessionKey());
  }

  async verifySession(token: string | undefined | null): Promise<{ openId: string; name: string; sessionVersion?: number } | null> {
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, sessionKey(), {
        algorithms: ["HS256"],
        issuer: "AVIRA",
        audience: requireAudience(),
      });
      const { openId, name, sessionVersion } = payload;
      if (typeof openId !== "string" || !openId || typeof name !== "string" ||
          (sessionVersion !== undefined && (!Number.isSafeInteger(sessionVersion) || Number(sessionVersion) < 1))) {
        logger.warn("auth.session_payload_invalid");
        return null;
      }
      return { openId, name, ...(typeof sessionVersion === "number" ? { sessionVersion } : {}) };
    } catch (error) {
      logger.warn("auth.session_verification_failed", { error });
      return null;
    }
  }

  async authenticateRequest(req: Request): Promise<User> {
    const cookies = req.headers.cookie ? parseCookieHeader(req.headers.cookie) : {};
    const session = await this.verifySession(cookies[COOKIE_NAME]);
    if (!session) throw ForbiddenError("Invalid AVIRA session");

    const user = await db.getUserByOpenId(session.openId);
    if (!user) throw ForbiddenError("Account not found");
    if (!sessionVersionMatches(session.sessionVersion, user.sessionVersion)) throw ForbiddenError("Session has been revoked");
    await db.upsertUser({ openId: user.openId, lastSignedIn: new Date() });
    return user;
  }
}

export const sdk = new AviraSessionAuth();
