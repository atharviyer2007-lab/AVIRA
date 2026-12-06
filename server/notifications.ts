import { createHash } from "node:crypto";
import { and, asc, eq, inArray, lte, or, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { consentRecords, notificationOutbox, notificationPreferences, partnerApplications, users } from "../drizzle/schema";
import { getDb } from "./db";
import { isFeatureEnabled } from "./_core/featureFlags";
import { logger } from "./_core/logger";

export type NotificationType = "booking_confirmation" | "payment_status" | "booking_cancellation" | "report_ready" | "partner_approved" | "partner_rejected";
export type SafeNotification = { type: NotificationType; recipientRef: string; payload: Record<string, number | string>; idempotencyKey: string };
export interface NotificationProvider { readonly id: string; send(input: { to: string; subject: string; text: string; idempotencyKey: string }): Promise<{ accepted: boolean; providerMessageId?: string }> }
export class NotificationProviderNotConfiguredError extends Error { constructor() { super("Notification provider not configured."); this.name = "NotificationProviderNotConfiguredError"; } }

/** No email is sent: captures an idempotent delivery result for development/tests only. */
export class MockNotificationProvider implements NotificationProvider {
  readonly id = "mock";
  readonly sent = new Map<string, { accepted: boolean; providerMessageId: string }>();
  async send(input: { to: string; subject: string; text: string; idempotencyKey: string }) {
    if (!/^\S+@\S+\.\S+$/.test(input.to)) throw new Error("Invalid recipient.");
    const existing = this.sent.get(input.idempotencyKey);
    if (existing) return existing;
    const result = { accepted: true, providerMessageId: `mock_${createHash("sha256").update(input.idempotencyKey).digest("hex").slice(0, 24)}` };
    this.sent.set(input.idempotencyKey, result);
    return result;
  }
}
const mockProvider = new MockNotificationProvider();
export function getNotificationProvider(env: NodeJS.ProcessEnv = process.env): NotificationProvider {
  const selected = (env.NOTIFICATION_PROVIDER ?? "mock").trim().toLowerCase();
  if (selected === "mock" && env.NODE_ENV !== "production") return mockProvider;
  throw new NotificationProviderNotConfiguredError();
}

/** Business callers pass only opaque IDs and allowlisted status values, never contact details. */
export async function enqueueNotification(tx: any, input: SafeNotification): Promise<void> {
  if (!isFeatureEnabled("NOTIFICATIONS_ENABLED")) return;
  if (!/^(?:user|partner):[1-9]\d{0,9}$/.test(input.recipientRef) || input.idempotencyKey.length > 160) return;
  const payload = JSON.stringify(input.payload);
  if (payload.length > 500) return;
  try { await tx.insert(notificationOutbox).values({ type: input.type, recipientRef: input.recipientRef, payload, status: "pending", idempotencyKey: input.idempotencyKey }).onDuplicateKeyUpdate({ set: { idempotencyKey: input.idempotencyKey } }); }
  catch { logger.warn("notification.outbox_unavailable", { notificationType: input.type }); }
}

function safeTemplate(type: NotificationType): { subject: string; text: string } {
  const text: Record<NotificationType, string> = {
    booking_confirmation: "Your AVIRA booking status has been updated. Sign in to AVIRA to review your account.",
    payment_status: "Your AVIRA payment status has changed. Sign in to AVIRA to review your account.",
    booking_cancellation: "Your AVIRA booking status has changed. Sign in to AVIRA to review your account.",
    report_ready: "A document is available in your AVIRA account. Sign in securely to review it. Do not reply to this email.",
    partner_approved: "Your AVIRA partner application status has been updated. Sign in to review your account.",
    partner_rejected: "Your AVIRA partner application status has been updated. Sign in to review your account.",
  };
  return { subject: "AVIRA account update", text: text[type] };
}
export function notificationRetryAt(attempt: number, now = new Date()) { return new Date(now.getTime() + Math.min(86_400_000, 30_000 * 2 ** Math.max(0, attempt - 1))); }
export async function sendWithTimeout(provider: NotificationProvider, input: { to: string; subject: string; text: string; idempotencyKey: string }, timeoutMs = 10_000) {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      provider.send(input),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Provider timeout.")), Math.max(100, Math.min(30_000, timeoutMs))); timer.unref?.(); }),
    ]);
  } finally { if (timer) clearTimeout(timer); }
}
function userIdFromRef(ref: string) { const m = /^user:([1-9]\d{0,9})$/.exec(ref); return m ? Number(m[1]) : null; }

export async function updateEmailPreferences(userId: number, input: { serviceEnabled: boolean; marketingEnabled: boolean; noticeVersion: string }) {
  if (!/^v[0-9]{1,4}(?:\.[0-9]{1,4})?$/.test(input.noticeVersion)) throw new TRPCError({ code: "BAD_REQUEST", message: "A valid notice version is required." });
  const db = await getDb(); if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Notification preferences are unavailable." });
  try { await db.transaction(async tx => {
    const [prior] = await tx.select().from(notificationPreferences).where(eq(notificationPreferences.userId, userId)).limit(1).for("update");
    const changed = !prior || prior.emailServiceEnabled !== input.serviceEnabled || prior.emailMarketingEnabled !== input.marketingEnabled || prior.consentVersion !== input.noticeVersion;
    const now = new Date();
    await tx.insert(notificationPreferences).values({ userId, emailServiceEnabled: input.serviceEnabled, emailMarketingEnabled: input.marketingEnabled, consentVersion: input.noticeVersion, consentedAt: input.serviceEnabled || input.marketingEnabled ? now : prior?.consentedAt ?? null, withdrawnAt: !input.serviceEnabled && !input.marketingEnabled ? now : null }).onDuplicateKeyUpdate({ set: { emailServiceEnabled: input.serviceEnabled, emailMarketingEnabled: input.marketingEnabled, consentVersion: input.noticeVersion, consentedAt: input.serviceEnabled || input.marketingEnabled ? now : prior?.consentedAt ?? null, withdrawnAt: !input.serviceEnabled && !input.marketingEnabled ? now : null } });
    if (changed) {
      if (prior?.emailServiceEnabled && !input.serviceEnabled) await tx.insert(consentRecords).values({ userId, category: "email_service", noticeVersion: input.noticeVersion, status: "withdrawn", occurredAt: now });
      else if (input.serviceEnabled && !prior?.emailServiceEnabled) await tx.insert(consentRecords).values({ userId, category: "email_service", noticeVersion: input.noticeVersion, status: "granted", occurredAt: now });
      if (prior?.emailMarketingEnabled && !input.marketingEnabled) await tx.insert(consentRecords).values({ userId, category: "email_marketing", noticeVersion: input.noticeVersion, status: "withdrawn", occurredAt: now });
      else if (input.marketingEnabled && !prior?.emailMarketingEnabled) await tx.insert(consentRecords).values({ userId, category: "email_marketing", noticeVersion: input.noticeVersion, status: "granted", occurredAt: now });
    }
  }); return { saved: true }; } catch { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Notification preferences are temporarily unavailable." }); }
}

/** Process a bounded batch. Stale processing leases are reclaimable after worker restart. */
export async function processNotificationBatch(limit = 20, now = new Date()) {
  if (!isFeatureEnabled("NOTIFICATIONS_ENABLED")) return { claimed: 0, sent: 0, suppressed: 0, failed: 0 };
  const db = await getDb(); if (!db) throw new Error("Notification store unavailable.");
  const maxAttempts = 5;
  const rows = await db.transaction(async (tx: any) => {
    const found = await tx.select().from(notificationOutbox).where(and(inArray(notificationOutbox.status, ["pending", "processing"]), lte(notificationOutbox.nextAttemptAt, now), or(eq(notificationOutbox.status, "pending"), lte(notificationOutbox.leaseUntil, now)))).orderBy(asc(notificationOutbox.nextAttemptAt), asc(notificationOutbox.id)).limit(Math.max(1, Math.min(100, limit))).for("update");
    const claimed = [];
    for (const row of found) {
      const updated = await tx.update(notificationOutbox).set({ status: "processing", attempts: row.attempts + 1, leaseUntil: new Date(now.getTime() + 120_000) }).where(and(eq(notificationOutbox.id, row.id), eq(notificationOutbox.status, row.status)));
      if (Number(updated?.[0]?.affectedRows ?? updated?.affectedRows ?? 0)) claimed.push({ ...row, attempts: row.attempts + 1 });
    }
    return claimed;
  });
  const counts = { claimed: rows.length, sent: 0, suppressed: 0, failed: 0 };
  for (const row of rows) {
    const userId = userIdFromRef(row.recipientRef);
    let to: string | null = null;
    if (userId) {
      const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
      const [prefs] = await db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, userId)).limit(1);
      if (prefs?.emailServiceEnabled && !prefs.withdrawnAt && user?.email) to = user.email;
    } else if (row.recipientRef.startsWith("partner:")) {
      const partnerId = Number(row.recipientRef.slice(8));
      if (Number.isSafeInteger(partnerId)) { const [partner] = await db.select({ email: partnerApplications.businessEmail }).from(partnerApplications).where(eq(partnerApplications.id, partnerId)).limit(1); /* partner-email consent is not yet modeled; never send */ void partner; }
    }
    if (!to) {
      await db.update(notificationOutbox).set({ status: "suppressed", leaseUntil: null, lastErrorCode: "consent_or_recipient_unavailable" }).where(eq(notificationOutbox.id, row.id)); counts.suppressed++; continue;
    }
    try {
      const template = safeTemplate(row.type as NotificationType);
      const provider = getNotificationProvider();
      const result = await sendWithTimeout(provider, { to, ...template, idempotencyKey: row.idempotencyKey });
      if (!result.accepted) throw new Error("Provider rejected delivery.");
      await db.update(notificationOutbox).set({ status: "sent", leaseUntil: null, lastErrorCode: null }).where(eq(notificationOutbox.id, row.id)); counts.sent++;
    } catch (error) {
      const terminal = row.attempts >= maxAttempts;
      await db.update(notificationOutbox).set({ status: terminal ? "failed" : "pending", leaseUntil: null, nextAttemptAt: notificationRetryAt(row.attempts, now), lastErrorCode: error instanceof NotificationProviderNotConfiguredError ? "provider_not_configured" : "delivery_failed" }).where(eq(notificationOutbox.id, row.id));
      logger.warn("notification.delivery_failed", { notificationId: row.id, notificationType: row.type, attempt: row.attempts, terminal }); counts.failed++;
    }
  }
  return counts;
}

export async function getMyEmailPreferences(userId: number) {
  if (!isFeatureEnabled("NOTIFICATIONS_ENABLED")) return { available: false };
  const db = await getDb(); if (!db) return { available: false };
  try { const [row] = await db.select({ emailServiceEnabled: notificationPreferences.emailServiceEnabled, emailMarketingEnabled: notificationPreferences.emailMarketingEnabled, consentVersion: notificationPreferences.consentVersion, withdrawnAt: notificationPreferences.withdrawnAt }).from(notificationPreferences).where(eq(notificationPreferences.userId, userId)).limit(1); return { available: true, preferences: row ?? { emailServiceEnabled: false, emailMarketingEnabled: false, consentVersion: null, withdrawnAt: null } }; }
  catch { return { available: false }; }
}
