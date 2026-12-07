import { createHmac, randomBytes } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { Request } from "express";
import { waitlistConsentRecords, waitlistLeads } from "../drizzle/schema";
import { WAITLIST_CONSENT_TEXT, WAITLIST_CONSENT_VERSION, WAITLIST_INTEREST_LABELS, type WaitlistInterest } from "../shared/waitlist";
import { getDb } from "./db";
import { consumePolicyAllowance } from "./submissionLimit";
import { sendSharedEmail } from "./email";
import { logger } from "./_core/logger";

function keyedTokenHash(token: string): string {
  const secret = process.env.AVIRA_SESSION_SECRET ?? "";
  if (secret.length < 32) throw new Error("AVIRA_SESSION_SECRET is not configured");
  return createHmac("sha256", secret).update(`waitlist-withdraw\0${token}`).digest("hex");
}

function clientIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || "unknown").slice(0, 120);
}

function publicOrigin(): string | null {
  const value = process.env.PUBLIC_APP_ORIGIN?.trim().replace(/\/$/, "");
  return value && /^https:\/\//i.test(value) ? value : null;
}

function adminRecipients(): string[] {
  return [...new Set((process.env.ADMIN_NOTIFY_EMAILS ?? "").split(/[;,]/).map(value => value.trim().toLowerCase()).filter(value => /^\S+@\S+\.\S+$/.test(value)))];
}

function isDuplicateError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: string; errno?: number };
  return candidate.code === "ER_DUP_ENTRY" || candidate.errno === 1062;
}

export type WaitlistInput = {
  name: string;
  email: string;
  postalCode: string;
  interest: WaitlistInterest;
  consentVersion: string;
  website?: string;
};

export async function submitWaitlistRequest(input: WaitlistInput, req: Request): Promise<{ accepted: true }> {
  let ipAllowed = false;
  try {
    ipAllowed = await consumePolicyAllowance(`waitlist-ip:${clientIp(req)}`, 15 * 60_000, 5);
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The request could not be saved." });
  }
  // Honeypot submissions are intentionally indistinguishable and do not touch storage.
  if (input.website?.trim()) return { accepted: true };
  if (input.consentVersion !== WAITLIST_CONSENT_VERSION) throw new TRPCError({ code: "BAD_REQUEST", message: "Please review the current consent notice and submit again." });
  if (/[\u0000-\u001f\u007f]/.test(input.name)) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid name." });
  const name = input.name.trim();
  if (name.length < 2 || name.length > 160) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid name." });
  const email = input.email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 320) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid email address." });
  if (!/^\d{6}$/.test(input.postalCode)) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a six-digit PIN code." });
  if (!(input.interest in WAITLIST_INTEREST_LABELS)) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose one of the listed interests." });
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The request could not be saved." });
  const [existing] = await db.select({ id: waitlistLeads.id }).from(waitlistLeads).where(eq(waitlistLeads.emailCanonical, email)).limit(1);
  if (existing) return { accepted: true };
  if (!ipAllowed) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many requests. Please try again later." });
  try {
    if (!await consumePolicyAllowance(`waitlist-email-minute:${email}`, 60_000, 1) || !await consumePolicyAllowance(`waitlist-email-hour:${email}`, 60 * 60_000, 5)) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many requests. Please try again later." });
    }
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The request could not be saved." });
  }
  const token = randomBytes(32).toString("base64url");
  const tokenHash = keyedTokenHash(token);
  const now = new Date();
  let leadId: number;
  try {
    const [created] = await db.transaction(async tx => {
      const [lead] = await tx.insert(waitlistLeads).values({ name, email, emailCanonical: email, postalCode: input.postalCode, interest: input.interest, consentVersion: WAITLIST_CONSENT_VERSION, consentedAt: now, withdrawTokenHash: tokenHash, userEmailStatus: "pending", adminEmailStatus: "pending" }).$returningId();
      await tx.insert(waitlistConsentRecords).values({ leadId: lead.id, consentVersion: WAITLIST_CONSENT_VERSION, consentText: WAITLIST_CONSENT_TEXT, status: "granted", occurredAt: now });
      return [lead] as const;
    });
    leadId = created.id;
  } catch (error) {
    if (isDuplicateError(error)) {
      const [existing] = await db.select({ id: waitlistLeads.id }).from(waitlistLeads).where(eq(waitlistLeads.emailCanonical, email)).limit(1);
      if (existing) return { accepted: true };
    }
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The request could not be saved." });
  }

  const origin = publicOrigin();
  const withdrawUrl = origin ? `${origin}/waitlist/withdraw?token=${encodeURIComponent(token)}` : "";
  const userResult = origin ? await sendSharedEmail({ kind: "waitlist_confirmation", to: email, withdrawUrl }) : { accepted: false as const };
  const recipients = adminRecipients();
  const adminUrl = origin ? `${origin}/admin/waitlist` : "";
  let adminAccepted = recipients.length > 0 && Boolean(origin);
  if (adminAccepted) {
    const deliveries = await Promise.all(recipients.map(to => sendSharedEmail({ kind: "waitlist_admin", to, name, postalCode: input.postalCode, interest: input.interest, adminUrl })));
    adminAccepted = deliveries.every(result => result.accepted);
  }
  try {
    await db.update(waitlistLeads).set({ userEmailStatus: userResult.accepted ? "sent" : "failed", adminEmailStatus: adminAccepted ? "sent" : "failed" }).where(eq(waitlistLeads.id, leadId));
  } catch {
    logger.warn("waitlist.delivery_status_update_failed", { leadId });
  }
  return { accepted: true };
}

/** A GET of the email link is read-only; deletion only happens after the page's explicit POST button. */
export async function withdrawWaitlistRequest(token: string): Promise<{ deleted: boolean }> {
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return { deleted: false };
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The request could not be deleted." });
  try {
    const result = await db.delete(waitlistLeads).where(eq(waitlistLeads.withdrawTokenHash, keyedTokenHash(token)));
    const affectedRows = (result[0] as { affectedRows?: number } | undefined)?.affectedRows ?? 0;
    return { deleted: Number(affectedRows) === 1 };
  } catch {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The request could not be deleted." });
  }
}

export async function listWaitlistForAdmin() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Waitlist records are unavailable." });
  try {
    return await db.select({ id: waitlistLeads.id, name: waitlistLeads.name, email: waitlistLeads.email, postalCode: waitlistLeads.postalCode, interest: waitlistLeads.interest, consentVersion: waitlistLeads.consentVersion, consentedAt: waitlistLeads.consentedAt, userEmailStatus: waitlistLeads.userEmailStatus, adminEmailStatus: waitlistLeads.adminEmailStatus, createdAt: waitlistLeads.createdAt }).from(waitlistLeads).orderBy(desc(waitlistLeads.createdAt)).limit(500);
  } catch {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Waitlist records are unavailable." });
  }
}
