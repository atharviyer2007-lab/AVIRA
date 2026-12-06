import { and, desc, eq, inArray, lte, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { adminAuditLog, bookingEvents, bookings, paymentEvents, payments, refunds } from "../drizzle/schema";
import { getDb } from "./db";
import { writeAdminAudit } from "./audit";
import { isFeatureEnabled } from "./_core/featureFlags";
import { getPaymentProvider, PaymentProviderNotConfiguredError, type VerifiedWebhookEvent } from "./paymentProvider";
import { enqueueNotification } from "./notifications";
import { assertTransition, type BookingStatus } from "./bookingState";

const unavailable = () => { throw new TRPCError({ code: "NOT_FOUND", message: "Payments are not available." }); };
export function assertPaymentsEnabled(env: NodeJS.ProcessEnv = process.env) {
  if (!isFeatureEnabled("BOOKING_ENABLED", env) || !isFeatureEnabled("PAYMENTS_ENABLED", env)) unavailable();
}
const dbOrThrow = async () => { const db = await getDb(); if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Payments are temporarily unavailable." }); return db; };
const dbRetryMessage = "Payment service is temporarily busy. Please retry shortly.";
const safeMessage = "Payment could not be completed. Please try again shortly.";
const retryable = new Set(["ER_LOCK_WAIT_TIMEOUT", "ER_LOCK_DEADLOCK", "ER_DUP_ENTRY", "1205", "1213", "1062"]);
function errorCode(error: unknown): string | undefined { const seen = new Set<unknown>(); let e: any = error; while (e && !seen.has(e)) { seen.add(e); const code = e.code ?? e.errno; if (code !== undefined && retryable.has(String(code))) return String(code); e = e.cause ?? e.originalError ?? e.driverError; } return undefined; }
function safeError(error: unknown): TRPCError { if (error instanceof TRPCError) return error; if (error instanceof PaymentProviderNotConfiguredError) return new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The selected payment provider is not configured." }); return new TRPCError({ code: "SERVICE_UNAVAILABLE", message: errorCode(error) ? dbRetryMessage : safeMessage }); }
function affected(result: any): number { return Number(result?.affectedRows ?? result?.[0]?.affectedRows ?? 0); }
function asMinor(value: string): number {
  const m = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(value);
  if (!m) throw new TRPCError({ code: "BAD_REQUEST", message: "The saved booking amount is invalid." });
  const minor = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0);
  if (!Number.isSafeInteger(minor) || minor <= 0) throw new TRPCError({ code: "BAD_REQUEST", message: "The saved booking amount is invalid." });
  return minor;
}
function eventAudit(tx: any, paymentId: number, actorUserId: number, action: string) { return writeAdminAudit(tx, { actorUserId, action: `payment:${action}`, entityType: "payment", entityId: paymentId }); }
async function addPaymentEvent(tx: any, e: { paymentId: number | null; provider: string; providerEventId: string; type: string; status?: string | null; amountMinor?: number | null; currency?: string | null; processed?: boolean }) {
  try {
    await tx.insert(paymentEvents).values({ paymentId: e.paymentId, provider: e.provider, providerEventId: e.providerEventId, type: e.type.slice(0, 80), status: e.status?.slice(0, 32) ?? null, amountMinor: e.amountMinor ?? null, currency: e.currency?.slice(0, 3) ?? null, processedAt: e.processed ? new Date() : null });
    return true;
  } catch (error) {
    if (["ER_DUP_ENTRY", "1062"].includes(errorCode(error) ?? "")) return false;
    throw error;
  }
}
function assertIdempotencyKey(key: string) { if (!key.trim() || key.length > 120) throw new TRPCError({ code: "BAD_REQUEST", message: "A valid payment idempotency key is required." }); }
function providerFor(providerName: string) {
  try { const provider = getPaymentProvider(); if (provider.id !== providerName) throw new PaymentProviderNotConfiguredError(); return provider; }
  catch { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The selected payment provider is not configured." }); }
}

export async function createPaymentOrder(userId: number, bookingId: number, idempotencyKey: string) {
  assertPaymentsEnabled(); assertIdempotencyKey(idempotencyKey);
  const db = await dbOrThrow();
  try {
    const provider = getPaymentProvider();
    return await db.transaction(async (tx: any) => {
      const [replay] = await tx.select().from(payments).where(eq(payments.idempotencyKey, idempotencyKey)).limit(1);
      if (replay) {
        if (replay.userId !== userId || replay.bookingId !== bookingId) throw new TRPCError({ code: "CONFLICT", message: "That idempotency key is already in use." });
        return { payment: replay, idempotent: true, isMock: replay.provider === "mock" };
      }
      const [booking] = await tx.select().from(bookings).where(and(eq(bookings.id, bookingId), eq(bookings.userId, userId))).limit(1).for("update");
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "Booking not found." });
      if (!["slot_reserved", "payment_pending"].includes(booking.status) || booking.expiresAt <= new Date()) throw new TRPCError({ code: "BAD_REQUEST", message: "This booking is not payable." });
      const [active] = await tx.select().from(payments).where(and(eq(payments.bookingId, bookingId), inArray(payments.status, ["created", "authorized", "captured", "partially_refunded", "needs_review"]))).limit(1);
      if (active) return { payment: active, idempotent: true, isMock: active.provider === "mock" };
      const amountMinor = asMinor(booking.priceInrSnapshot);
      const order = await provider.createOrder({ amountMinor, currency: "INR", idempotencyKey });
      const [inserted] = await tx.insert(payments).values({ bookingId, userId, provider: provider.id, providerOrderId: order.orderId, amountMinor, currency: "INR", status: "created", idempotencyKey }).$returningId();
      const now = new Date(); const windowMinutesRaw = Number(process.env.PAYMENT_WINDOW_MINUTES ?? 15); const windowMinutes = Number.isFinite(windowMinutesRaw) && windowMinutesRaw > 0 && windowMinutesRaw <= 120 ? windowMinutesRaw : 15;
      if (booking.status === "slot_reserved") {
        assertTransition("slot_reserved", "payment_pending");
        const changed = await tx.update(bookings).set({ status: "payment_pending", expiresAt: new Date(now.getTime() + windowMinutes * 60_000) }).where(and(eq(bookings.id, bookingId), eq(bookings.status, "slot_reserved")));
        if (!affected(changed)) throw new TRPCError({ code: "CONFLICT", message: "Booking changed while starting payment. Please retry." });
        await tx.insert(bookingEvents).values({ bookingId, fromStatus: "slot_reserved", toStatus: "payment_pending", actorType: "user" });
        await writeAdminAudit(tx, { actorUserId: userId, action: "booking:payment_pending", entityType: "booking", entityId: bookingId });
      } else {
        await tx.update(bookings).set({ expiresAt: new Date(now.getTime() + windowMinutes * 60_000) }).where(and(eq(bookings.id, bookingId), eq(bookings.status, "payment_pending")));
      }
      await eventAudit(tx, inserted.id, userId, "created");
      const [payment] = await tx.select().from(payments).where(eq(payments.id, inserted.id)).limit(1);
      return { payment, idempotent: false, isMock: provider.isMock };
    });
  } catch (error) {
    if (["ER_DUP_ENTRY", "1062"].includes(errorCode(error) ?? "")) {
      const [existing] = await db.select().from(payments).where(eq(payments.idempotencyKey, idempotencyKey)).limit(1);
      if (existing && existing.userId === userId && existing.bookingId === bookingId) return { payment: existing, idempotent: true, isMock: existing.provider === "mock" };
    }
    throw safeError(error);
  }
}

async function applyVerifiedCapture(db: any, paymentId: number, providerPayment: { orderId: string; paymentId: string; amountMinor: number; currency: string; status: string }, eventId: string, actorUserId = 0) {
  return db.transaction(async (tx: any) => {
    const [payment] = await tx.select().from(payments).where(eq(payments.id, paymentId)).limit(1).for("update");
    if (!payment) throw new TRPCError({ code: "NOT_FOUND", message: "Payment not found." });
    const [booking] = await tx.select().from(bookings).where(eq(bookings.id, payment.bookingId)).limit(1).for("update");
    if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "Booking not found." });
    const mismatch = providerPayment.orderId !== payment.providerOrderId || providerPayment.amountMinor !== payment.amountMinor || providerPayment.currency !== "INR" || !["authorized", "captured", "failed"].includes(providerPayment.status);
    const isLate = booking.status !== "payment_pending" || booking.expiresAt <= new Date() || payment.status === "needs_review" || payment.status === "refunded" || payment.status === "partially_refunded";
    if (mismatch || isLate) {
      if (!["needs_review", "refunded"].includes(payment.status)) {
        const changed = await tx.update(payments).set({ status: "needs_review", providerPaymentId: providerPayment.paymentId }).where(and(eq(payments.id, payment.id), eq(payments.status, payment.status)));
        if (affected(changed)) await eventAudit(tx, payment.id, actorUserId, "needs_review");
      }
      await addPaymentEvent(tx, { paymentId: payment.id, provider: payment.provider, providerEventId: eventId, type: mismatch ? "capture_mismatch" : "late_capture", status: "needs_review", amountMinor: providerPayment.amountMinor, currency: providerPayment.currency, processed: true });
      return { status: "needs_review" as const, bookingStatus: booking.status };
    }
    if (providerPayment.status !== "captured") {
      const next = providerPayment.status as "authorized" | "failed";
      if (!["captured", "refunded", "partially_refunded", "needs_review"].includes(payment.status) && payment.status !== next) {
        const changed = await tx.update(payments).set({ status: next, providerPaymentId: providerPayment.paymentId }).where(and(eq(payments.id, payment.id), eq(payments.status, payment.status)));
        if (affected(changed)) await eventAudit(tx, payment.id, actorUserId, next);
      }
      await addPaymentEvent(tx, { paymentId: payment.id, provider: payment.provider, providerEventId: eventId, type: `verified_${next}`, status: next, amountMinor: providerPayment.amountMinor, currency: providerPayment.currency, processed: true });
      return { status: payment.status === "captured" ? "captured" as const : next, bookingStatus: booking.status };
    }
    const providerChanged = payment.status === "captured" ? 0 : affected(await tx.update(payments).set({ status: "captured", providerPaymentId: providerPayment.paymentId }).where(and(eq(payments.id, payment.id), inArray(payments.status, ["created", "authorized", "failed"]))));
    await addPaymentEvent(tx, { paymentId: payment.id, provider: payment.provider, providerEventId: eventId, type: "capture_verified", status: "captured", amountMinor: providerPayment.amountMinor, currency: providerPayment.currency, processed: true });
    if (booking.status === "payment_pending") {
      assertTransition("payment_pending", "confirmed");
      const changed = await tx.update(bookings).set({ status: "confirmed" }).where(and(eq(bookings.id, booking.id), eq(bookings.status, "payment_pending"), sql`${bookings.expiresAt} > NOW()`));
      if (affected(changed)) {
        await tx.insert(bookingEvents).values({ bookingId: booking.id, fromStatus: "payment_pending", toStatus: "confirmed", actorType: "system" });
        await writeAdminAudit(tx, { actorUserId, action: "booking:confirmed", entityType: "booking", entityId: booking.id });
        await enqueueNotification(tx, { type: "booking_confirmation", recipientRef: `user:${booking.userId}`, payload: { bookingId: booking.id, status: "confirmed" }, idempotencyKey: `booking-confirmed:${booking.id}` });
      }
    }
    if (providerChanged) {
      await eventAudit(tx, payment.id, actorUserId, "captured");
      await enqueueNotification(tx, { type: "payment_status", recipientRef: `user:${payment.userId}`, payload: { bookingId: booking.id, status: "captured" }, idempotencyKey: `payment-captured:${payment.id}` });
    }
    return { status: "captured" as const, bookingStatus: booking.status === "payment_pending" ? "confirmed" as const : booking.status };
  });
}

export async function verifyPayment(userId: number, paymentId: number, providerPaymentId: string, signature: string) {
  assertPaymentsEnabled(); const db = await dbOrThrow();
  try {
    const [payment] = await db.select().from(payments).where(and(eq(payments.id, paymentId), eq(payments.userId, userId))).limit(1);
    if (!payment) throw new TRPCError({ code: "NOT_FOUND", message: "Payment not found." });
    const provider = providerFor(payment.provider);
    if (!await provider.verifyPayment({ orderId: payment.providerOrderId, paymentId: providerPaymentId, signature })) throw new TRPCError({ code: "BAD_REQUEST", message: "Payment verification failed." });
    const remote = await provider.fetchPayment(providerPaymentId);
    if (!remote) throw new TRPCError({ code: "BAD_REQUEST", message: "Payment could not be verified yet. Please retry." });
    return await applyVerifiedCapture(db, payment.id, remote, `verify:${payment.id}:${providerPaymentId}`.slice(0, 180), userId);
  } catch (error) { throw safeError(error); }
}

export async function simulateMockPayment(userId: number, paymentId: number) {
  assertPaymentsEnabled(); const db = await dbOrThrow();
  try {
    const [payment] = await db.select().from(payments).where(and(eq(payments.id, paymentId), eq(payments.userId, userId))).limit(1);
    if (!payment) throw new TRPCError({ code: "NOT_FOUND", message: "Payment not found." });
    const provider = providerFor(payment.provider);
    if (!provider.isMock || !provider.simulateCapture) throw new TRPCError({ code: "BAD_REQUEST", message: "Test capture is available only in mock test mode." });
    const capture = await provider.simulateCapture(payment.providerOrderId);
    if (!await provider.verifyPayment({ orderId: payment.providerOrderId, paymentId: capture.payment.paymentId, signature: capture.signature })) throw new TRPCError({ code: "BAD_REQUEST", message: "Test payment verification failed." });
    const remote = await provider.fetchPayment(capture.payment.paymentId);
    if (!remote) throw new TRPCError({ code: "BAD_REQUEST", message: "Test payment could not be verified." });
    return await applyVerifiedCapture(db, payment.id, remote, `mock-capture:${payment.id}:${remote.paymentId}`.slice(0, 180), userId);
  } catch (error) { throw safeError(error); }
}

export async function processPaymentWebhookEvent(event: VerifiedWebhookEvent, providerName: string) {
  const db = await dbOrThrow();
  try {
    return await db.transaction(async (tx: any) => {
      const [payment] = event.orderId ? await tx.select().from(payments).where(and(eq(payments.providerOrderId, event.orderId), eq(payments.provider, providerName))).limit(1) : [];
      const inserted = await addPaymentEvent(tx, { paymentId: payment?.id ?? null, provider: providerName, providerEventId: event.eventId, type: event.type, status: event.status, amountMinor: event.amountMinor, currency: event.currency, processed: true });
      if (!inserted) return { duplicate: true };
      if (!payment) return { duplicate: false, unknownOrder: true };
      if (!event.paymentId) return { duplicate: false, recorded: true };
      if (event.status === "authorized" || event.status === "failed") {
        const canAdvance = event.status === "authorized" ? payment.status === "created" : ["created", "authorized"].includes(payment.status);
        if (canAdvance) {
          const changed = await tx.update(payments).set({ status: event.status }).where(and(eq(payments.id, payment.id), eq(payments.status, payment.status)));
          if (affected(changed)) await eventAudit(tx, payment.id, 0, event.status);
        }
        return { duplicate: false, recorded: true };
      }
      if (event.status !== "captured") return { duplicate: false, recorded: true };
      const provider = providerFor(providerName);
      const remote = await provider.fetchPayment(event.paymentId);
      if (!remote) {
        if (!["captured", "refunded", "partially_refunded", "needs_review"].includes(payment.status)) {
          const changed = await tx.update(payments).set({ status: "needs_review" }).where(and(eq(payments.id, payment.id), eq(payments.status, payment.status)));
          if (affected(changed)) await eventAudit(tx, payment.id, 0, "needs_review");
        }
        return { duplicate: false, needsReview: true };
      }
      // Nested transaction helpers cannot share the event transaction; capture application is repeated atomically below.
      const [current] = await tx.select().from(payments).where(eq(payments.id, payment.id)).limit(1).for("update");
      const [booking] = await tx.select().from(bookings).where(eq(bookings.id, payment.bookingId)).limit(1).for("update");
      const mismatch = remote.orderId !== current.providerOrderId || remote.amountMinor !== current.amountMinor || remote.currency !== "INR" || remote.status !== "captured" || event.amountMinor !== null && event.amountMinor !== current.amountMinor || event.currency !== null && event.currency !== "INR";
      const late = !booking || booking.status !== "payment_pending" || booking.expiresAt <= new Date() || ["needs_review", "refunded", "partially_refunded"].includes(current.status);
      if (mismatch || late) {
        if (current.status !== "needs_review") { const changed = await tx.update(payments).set({ status: "needs_review", providerPaymentId: remote.paymentId }).where(and(eq(payments.id, current.id), eq(payments.status, current.status))); if (affected(changed)) await eventAudit(tx, current.id, 0, "needs_review"); }
        await tx.update(paymentEvents).set({ status: "needs_review" }).where(eq(paymentEvents.providerEventId, event.eventId));
        return { duplicate: false, needsReview: true };
      }
      if (current.status !== "captured") {
        const changed = await tx.update(payments).set({ status: "captured", providerPaymentId: remote.paymentId }).where(and(eq(payments.id, current.id), inArray(payments.status, ["created", "authorized", "failed"])));
        if (affected(changed)) {
          await eventAudit(tx, current.id, 0, "captured");
          await enqueueNotification(tx, { type: "payment_status", recipientRef: `user:${payment.userId}`, payload: { bookingId: booking.id, status: "captured" }, idempotencyKey: `payment-captured:${payment.id}` });
        }
      }
      const bookingChanged = await tx.update(bookings).set({ status: "confirmed" }).where(and(eq(bookings.id, booking.id), eq(bookings.status, "payment_pending"), sql`${bookings.expiresAt} > NOW()`));
      if (affected(bookingChanged)) {
        await tx.insert(bookingEvents).values({ bookingId: booking.id, fromStatus: "payment_pending", toStatus: "confirmed", actorType: "system" });
        await writeAdminAudit(tx, { actorUserId: 0, action: "booking:confirmed", entityType: "booking", entityId: booking.id });
        await enqueueNotification(tx, { type: "booking_confirmation", recipientRef: `user:${booking.userId}`, payload: { bookingId: booking.id, status: "confirmed" }, idempotencyKey: `booking-confirmed:${booking.id}` });
      }
      await tx.update(paymentEvents).set({ status: "captured" }).where(eq(paymentEvents.providerEventId, event.eventId));
      return { duplicate: false, captured: true };
    });
  } catch (error) { throw safeError(error); }
}

export async function requestRefund(input: { paymentId: number; amountMinor: number; reasonCode: string; idempotencyKey: string; actorUserId: number; requestedByType?: "user" | "admin" | "system" }) {
  assertPaymentsEnabled(); assertIdempotencyKey(input.idempotencyKey);
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 || !/^[a-z0-9_-]{2,80}$/i.test(input.reasonCode)) throw new TRPCError({ code: "BAD_REQUEST", message: "Refund request is invalid." });
  const db = await dbOrThrow();
  try {
    const provider = getPaymentProvider();
    return await db.transaction(async (tx: any) => {
      const [prior] = await tx.select().from(refunds).where(eq(refunds.idempotencyKey, input.idempotencyKey)).limit(1);
      if (prior) { if (prior.paymentId !== input.paymentId) throw new TRPCError({ code: "CONFLICT", message: "That refund idempotency key is already in use." }); return { refund: prior, idempotent: true }; }
      const [payment] = await tx.select().from(payments).where(eq(payments.id, input.paymentId)).limit(1).for("update");
      const [racedPrior] = await tx.select().from(refunds).where(eq(refunds.idempotencyKey, input.idempotencyKey)).limit(1);
      if (racedPrior) { if (racedPrior.paymentId !== input.paymentId) throw new TRPCError({ code: "CONFLICT", message: "That refund idempotency key is already in use." }); return { refund: racedPrior, idempotent: true }; }
      if (!payment) throw new TRPCError({ code: "NOT_FOUND", message: "Payment not found." });
      if (payment.provider !== provider.id || !["captured", "partially_refunded"].includes(payment.status)) throw new TRPCError({ code: "BAD_REQUEST", message: "This payment is not refundable." });
      const previous = await tx.select({ amountMinor: refunds.amountMinor }).from(refunds).where(and(eq(refunds.paymentId, payment.id), eq(refunds.status, "processed")));
      const already = previous.reduce((sum: number, row: any) => sum + row.amountMinor, 0);
      if (input.amountMinor > payment.amountMinor - already) throw new TRPCError({ code: "BAD_REQUEST", message: "Refund amount exceeds the captured balance." });
      const result = await provider.refund({ paymentId: payment.providerPaymentId ?? payment.providerOrderId, amountMinor: input.amountMinor, idempotencyKey: input.idempotencyKey });
      const full = input.amountMinor + already === payment.amountMinor;
      const [created] = await tx.insert(refunds).values({ paymentId: payment.id, providerRefundId: result.refundId, amountMinor: input.amountMinor, status: result.status === "processed" ? "processed" : "failed", reasonCode: input.reasonCode, requestedByType: input.requestedByType ?? "admin", idempotencyKey: input.idempotencyKey }).$returningId();
      if (result.status === "processed") {
        await tx.update(payments).set({ status: full ? "refunded" : "partially_refunded" }).where(eq(payments.id, payment.id));
        await eventAudit(tx, payment.id, input.actorUserId, full ? "refunded" : "partially_refunded");
      }
      await addPaymentEvent(tx, { paymentId: payment.id, provider: payment.provider, providerEventId: `refund:${created.id}:${input.idempotencyKey}`.slice(0, 180), type: result.status === "processed" ? "refund_processed" : "refund_failed", status: result.status, amountMinor: input.amountMinor, currency: payment.currency, processed: true });
      const [refund] = await tx.select().from(refunds).where(eq(refunds.id, created.id)).limit(1);
      return { refund, idempotent: false };
    });
  } catch (error) { throw safeError(error); }
}

export async function listMyPayments(userId: number) {
  assertPaymentsEnabled(); const db = await dbOrThrow();
  try { return await db.select({ id: payments.id, bookingId: payments.bookingId, amountMinor: payments.amountMinor, currency: payments.currency, provider: payments.provider, status: payments.status, createdAt: payments.createdAt, updatedAt: payments.updatedAt }).from(payments).where(eq(payments.userId, userId)).orderBy(desc(payments.createdAt)); }
  catch { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Payments are not available yet." }); }
}
export async function listAdminPayments(input: { status?: string; limit?: number } = {}) {
  assertPaymentsEnabled(); const db = await dbOrThrow();
  try { return await db.select({ id: payments.id, bookingId: payments.bookingId, userId: payments.userId, provider: payments.provider, providerOrderId: payments.providerOrderId, providerPaymentId: payments.providerPaymentId, amountMinor: payments.amountMinor, currency: payments.currency, status: payments.status, createdAt: payments.createdAt, updatedAt: payments.updatedAt }).from(payments).where(input.status ? eq(payments.status, input.status as any) : undefined).orderBy(desc(payments.createdAt)).limit(Math.max(1, Math.min(200, input.limit ?? 100))); }
  catch { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Payments are not available yet." }); }
}
export async function markPaymentNeedsReview(paymentId: number, eventId: string) {
  const db = await dbOrThrow();
  try { await db.transaction(async tx => { const [row] = await tx.select().from(payments).where(eq(payments.id, paymentId)).limit(1).for("update"); if (!row || row.status === "needs_review") return; const changed = await tx.update(payments).set({ status: "needs_review" }).where(and(eq(payments.id, paymentId), eq(payments.status, row.status))); if (affected(changed)) { await eventAudit(tx, paymentId, 0, "needs_review"); await addPaymentEvent(tx, { paymentId, provider: row.provider, providerEventId: eventId, type: "booking_cancelled_paid", status: "needs_review", amountMinor: row.amountMinor, currency: row.currency, processed: true }); } }); }
  catch (error) { throw safeError(error); }
}
export async function reconcilePayments(days = 30, apply = false) {
  assertPaymentsEnabled(); const db = await dbOrThrow();
  try {
    const since = new Date(Date.now() - Math.max(1, Math.min(365, days)) * 86_400_000);
    const rows = await db.select().from(payments).where(lte(payments.createdAt, new Date())).orderBy(desc(payments.createdAt)).limit(5000);
    const provider = getPaymentProvider(); const mismatches: number[] = []; let checked = 0;
    for (const row of rows.filter(p => p.createdAt >= since)) {
      checked++; const remote = row.providerPaymentId ? await provider.fetchPayment(row.providerPaymentId) : null;
      if (!remote || remote.orderId !== row.providerOrderId || remote.amountMinor !== row.amountMinor || remote.currency !== row.currency || ((row.status === "captured" || row.status === "refunded" || row.status === "partially_refunded") && remote.status !== "captured")) {
        mismatches.push(row.id); if (apply) await markPaymentNeedsReview(row.id, `reconcile:${row.id}:${Date.now()}`.slice(0, 180));
      }
    }
    return { checked, mismatchCount: mismatches.length, mismatchPaymentIds: mismatches };
  } catch (error) { throw safeError(error); }
}
