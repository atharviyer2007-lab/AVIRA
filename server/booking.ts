import { and, asc, desc, eq, inArray, isNull, lte, notExists, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { bookingEvents, bookings, customerAddresses, labLocations, labs, labSlots, labTests, paymentEvents, payments } from "../drizzle/schema";
import { getDb } from "./db";
import { writeAdminAudit } from "./audit";
import { isFeatureEnabled } from "./_core/featureFlags";
import { enqueueNotification } from "./notifications";
import { logger } from "./_core/logger";
import { publicPrice } from "./labProvider";
import { assertTransition, cancellationPolicy, isCancellationAllowed, isReservationHeld, type BookingActor, type BookingStatus } from "./bookingState";

const unavailable = () => { throw new TRPCError({ code: "NOT_FOUND", message: "Booking is not available." }); };
export function assertBookingEnabled(env: NodeJS.ProcessEnv = process.env) { if (!isFeatureEnabled("BOOKING_ENABLED", env)) unavailable(); }
const dbOrThrow = async () => { const db = await getDb(); if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Booking is temporarily unavailable." }); return db; };
const holdMinutes = () => { const value = Number(process.env.BOOKING_HOLD_MINUTES ?? 15); return Number.isFinite(value) && value > 0 && value <= 120 ? value : 15; };
const retryMessage = "Booking could not be completed because of temporary database contention. Please retry shortly.";
const safeFailureMessage = "Booking could not be completed. Please try again shortly.";
const retryableCodes = new Set(["ER_LOCK_WAIT_TIMEOUT", "ER_LOCK_DEADLOCK", "ER_DUP_ENTRY", "1205", "1213", "1062"]);
function databaseCode(error: unknown): string | undefined {
  const seen = new Set<unknown>(); let current: any = error;
  while (current && !seen.has(current)) { seen.add(current); const code = current.code ?? current.errno; if (code !== undefined && retryableCodes.has(String(code))) return String(code); current = current.cause ?? current.originalError ?? current.driverError; }
  return undefined;
}
function safeBookingError(error: unknown): TRPCError {
  if (error instanceof TRPCError) return error;
  return new TRPCError({ code: "SERVICE_UNAVAILABLE", message: databaseCode(error) ? retryMessage : safeFailureMessage });
}
function affectedRows(result: any): number { return Number(result?.affectedRows ?? result?.[0]?.affectedRows ?? 0); }
function isMissingPaymentsTable(error: unknown): boolean { const seen = new Set<unknown>(); let e: any = error; while (e && !seen.has(e)) { seen.add(e); if (["ER_NO_SUCH_TABLE", "1146"].includes(String(e.code ?? e.errno))) return true; e = e.cause ?? e.originalError ?? e.driverError; } return false; }
async function eventAndAudit(tx: any, bookingId: number, fromStatus: BookingStatus | null, toStatus: BookingStatus, actorType: BookingActor, actorUserId: number) {
  await tx.insert(bookingEvents).values({ bookingId, fromStatus, toStatus, actorType });
  await writeAdminAudit(tx, { actorUserId, action: `booking:${toStatus}`, entityType: "booking", entityId: bookingId });
}
/** Release capacity exactly once; call only after a conditional status transition wins. */
async function releaseSlotOnce(tx: any, booking: typeof bookings.$inferSelect) {
  if (!isReservationHeld(booking.status as BookingStatus) || booking.slotReleasedAt) return false;
  const marked = await tx.update(bookings).set({ slotReleasedAt: new Date() }).where(and(eq(bookings.id, booking.id), isNull(bookings.slotReleasedAt)));
  if (!affectedRows(marked)) return false;
  await tx.update(labSlots).set({ reservedCount: sql`GREATEST(${labSlots.reservedCount} - 1, 0)` }).where(eq(labSlots.id, booking.slotId));
  return true;
}
async function transitionToExpired(tx: any, booking: typeof bookings.$inferSelect, actorUserId: number, now: Date): Promise<boolean> {
  const from = booking.status as BookingStatus;
  if (!isReservationHeld(from) || from === "confirmed" || booking.expiresAt > now) return false;
  const changed = await tx.update(bookings).set({ status: "expired" }).where(and(eq(bookings.id, booking.id), eq(bookings.status, from), lte(bookings.expiresAt, now)));
  if (!affectedRows(changed)) return false;
  await releaseSlotOnce(tx, booking);
  await eventAndAudit(tx, booking.id, from, "expired", "system", actorUserId);
  await enqueueNotification(tx, { type: "booking_cancellation", recipientRef: `user:${booking.userId}`, payload: { bookingId: booking.id, status: "expired" }, idempotencyKey: `booking-expired:${booking.id}` });
  return true;
}
async function expireStaleInTransaction(tx: any, now: Date, slotIds?: number[], batchSize = 500): Promise<number> {
  const conditions = [inArray(bookings.status, ["slot_reserved", "payment_pending"]), lte(bookings.expiresAt, now)];
  if (slotIds) { if (!slotIds.length) return 0; conditions.push(inArray(bookings.slotId, slotIds)); }
  if (isFeatureEnabled("PAYMENTS_ENABLED")) {
    try { conditions.push(notExists(tx.select({ id: payments.id }).from(payments).where(and(eq(payments.bookingId, bookings.id), inArray(payments.status, ["authorized", "captured"]))))); }
    catch (error) { if (!isMissingPaymentsTable(error)) throw error; }
  }
  let stale;
  try { stale = await tx.select().from(bookings).where(and(...conditions)).orderBy(asc(bookings.expiresAt)).limit(batchSize); }
  catch (error) {
    if (!isFeatureEnabled("PAYMENTS_ENABLED") || !isMissingPaymentsTable(error)) throw error;
    const fallback = [inArray(bookings.status, ["slot_reserved", "payment_pending"]), lte(bookings.expiresAt, now)];
    if (slotIds) fallback.push(inArray(bookings.slotId, slotIds));
    stale = await tx.select().from(bookings).where(and(...fallback)).orderBy(asc(bookings.expiresAt)).limit(batchSize);
  }
  let expired = 0; for (const booking of stale) if (await transitionToExpired(tx, booking, 0, now)) expired++;
  return expired;
}
/** Lazy expiry invoked before slot availability is returned or capacity is reserved. */
export async function expireStaleHoldsForSlots(slotIds: number[]): Promise<number> {
  if (!slotIds.length) return 0;
  const db = await dbOrThrow();
  try { return await db.transaction((tx: any) => expireStaleInTransaction(tx, new Date(), slotIds)); }
  catch (error) { throw safeBookingError(error); }
}
/** Scheduler entry point. Repeated invocations are safe and release capacity exactly once. */
export async function expireStaleHolds(batchSize = 500): Promise<number> {
  const db = await dbOrThrow();
  try {
    return await db.transaction(async (tx: any) => expireStaleInTransaction(tx, new Date(), undefined, Math.max(1, Math.min(5000, batchSize))));
  } catch (error) { throw safeBookingError(error); }
}
export async function createBooking(input: { userId: number; labId: number; labLocationId: number; labTestId: number; testSlug: string; slotId: number; addressId?: number | null; idempotencyKey: string }) {
  assertBookingEnabled(); const db = await dbOrThrow();
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length > 120) throw new TRPCError({ code: "BAD_REQUEST", message: "A valid idempotency key is required." });
  try {
    return await db.transaction(async (tx: any) => {
      const [existing] = await tx.select().from(bookings).where(and(eq(bookings.userId, input.userId), eq(bookings.idempotencyKey, input.idempotencyKey))).limit(1);
      if (existing) return { booking: existing, idempotent: true };
      await expireStaleInTransaction(tx, new Date(), [input.slotId]);
      const [price] = await tx.select({ labId: labTests.labId, labTestId: labTests.id, testSlug: labTests.testSlug, priceInr: labTests.priceInr, source: labTests.source, lastVerifiedAt: labTests.lastVerifiedAt, labStatus: labs.status }).from(labTests).innerJoin(labs, eq(labTests.labId, labs.id)).where(and(eq(labTests.id, input.labTestId), eq(labTests.labId, input.labId), eq(labTests.testSlug, input.testSlug), eq(labTests.isActive, true))).limit(1);
      if (!price || price.labStatus !== "approved") throw new TRPCError({ code: "BAD_REQUEST", message: "This laboratory offer is not bookable." });
      const offer = publicPrice({ approved: price.labStatus === "approved", priceInr: price.priceInr, source: price.source, lastVerifiedAt: price.lastVerifiedAt }, Number(process.env.AVIRA_PRICE_MAX_AGE_DAYS ?? 30));
      if (!offer.available) throw new TRPCError({ code: "BAD_REQUEST", message: "This price is missing verification or is stale." });
      const [location] = await tx.select({ id: labLocations.id }).from(labLocations).where(and(eq(labLocations.id, input.labLocationId), eq(labLocations.labId, input.labId), eq(labLocations.isActive, true))).limit(1);
      const [slot] = await tx.select().from(labSlots).where(and(eq(labSlots.id, input.slotId), eq(labSlots.labLocationId, input.labLocationId))).limit(1);
      if (!location || !slot || slot.startsAt <= new Date() || slot.reservedCount >= slot.capacity) throw new TRPCError({ code: "BAD_REQUEST", message: "No slots are available." });
      if (input.addressId) { const [address] = await tx.select({ id: customerAddresses.id }).from(customerAddresses).where(and(eq(customerAddresses.id, input.addressId), eq(customerAddresses.userId, input.userId), isNull(customerAddresses.deletedAt))).limit(1); if (!address) throw new TRPCError({ code: "BAD_REQUEST", message: "The saved address is not available." }); }
      const now = new Date(); const expiresAt = new Date(now.getTime() + holdMinutes() * 60_000);
      const [created] = await tx.insert(bookings).values({ userId: input.userId, labId: input.labId, labLocationId: input.labLocationId, labTestId: price.labTestId, testSlug: price.testSlug, slotId: input.slotId, addressId: input.addressId ?? null, status: "requested", priceInrSnapshot: price.priceInr!, priceSource: price.source!, priceVerifiedAt: price.lastVerifiedAt!, idempotencyKey: input.idempotencyKey, expiresAt }).$returningId();
      const reservation = await tx.update(labSlots).set({ reservedCount: sql`${labSlots.reservedCount} + 1` }).where(and(eq(labSlots.id, input.slotId), sql`${labSlots.reservedCount} < ${labSlots.capacity}`, sql`${labSlots.startsAt} > NOW()`));
      if (!affectedRows(reservation)) throw new TRPCError({ code: "BAD_REQUEST", message: "No slots are available." });
      const statusUpdate = await tx.update(bookings).set({ status: "slot_reserved" }).where(and(eq(bookings.id, created.id), eq(bookings.status, "requested")));
      if (!affectedRows(statusUpdate)) throw new TRPCError({ code: "CONFLICT", message: "Booking changed unexpectedly. Please retry." });
      await eventAndAudit(tx, created.id, null, "requested", "user", input.userId);
      await eventAndAudit(tx, created.id, "requested", "slot_reserved", "user", input.userId);
      return { booking: { ...created, status: "slot_reserved" as const, expiresAt }, idempotent: false };
    });
  } catch (error) {
    if (["ER_DUP_ENTRY", "1062", "ER_LOCK_WAIT_TIMEOUT", "ER_LOCK_DEADLOCK", "1205", "1213"].includes(databaseCode(error) ?? "")) {
      try { const [existing] = await db.select().from(bookings).where(and(eq(bookings.userId, input.userId), eq(bookings.idempotencyKey, input.idempotencyKey))).limit(1); if (existing) return { booking: existing, idempotent: true }; }
      catch (lookupError) { throw safeBookingError(lookupError); }
    }
    throw safeBookingError(error);
  }
}
export async function listMyBookings(userId: number) { assertBookingEnabled(); const db = await dbOrThrow(); return db.select().from(bookings).where(eq(bookings.userId, userId)).orderBy(desc(bookings.createdAt)); }
export async function cancelBooking(userId: number, bookingId: number, actorType: BookingActor = "user") {
  assertBookingEnabled(); const db = await dbOrThrow();
  try {
    return await db.transaction(async (tx: any) => {
      const [booking] = await tx.select().from(bookings).where(and(eq(bookings.id, bookingId), actorType === "user" ? eq(bookings.userId, userId) : undefined)).limit(1);
      if (!booking) throw new TRPCError({ code: "NOT_FOUND", message: "Booking not found." });
      if (!isCancellationAllowed(booking.status as BookingStatus)) throw new TRPCError({ code: "BAD_REQUEST", message: "This booking cannot be cancelled." });
      const from = booking.status as BookingStatus;
      const changed = await tx.update(bookings).set({ status: "cancelled", cancelledAt: new Date(), cancelReason: "user_requested" }).where(and(eq(bookings.id, bookingId), eq(bookings.status, from)));
      if (!affectedRows(changed)) return { ...booking, status: from };
      await releaseSlotOnce(tx, booking);
      if (isFeatureEnabled("PAYMENTS_ENABLED") && from === "confirmed") {
        let paid: any;
        try { [paid] = await tx.select().from(payments).where(and(eq(payments.bookingId, bookingId), inArray(payments.status, ["authorized", "captured", "partially_refunded"]))).limit(1).for("update"); }
        catch (error) { if (!isMissingPaymentsTable(error)) throw error; }
        if (paid) {
          const paymentChanged = await tx.update(payments).set({ status: "needs_review" }).where(and(eq(payments.id, paid.id), eq(payments.status, paid.status)));
          if (affectedRows(paymentChanged)) {
            await tx.insert(paymentEvents).values({ paymentId: paid.id, provider: paid.provider, providerEventId: `booking-cancel:${paid.id}:${bookingId}`, type: "booking_cancelled_paid", status: "needs_review", amountMinor: paid.amountMinor, currency: paid.currency, processedAt: new Date() });
            await writeAdminAudit(tx, { actorUserId: userId, action: "payment:needs_review", entityType: "payment", entityId: paid.id });
          }
        }
      }
      await eventAndAudit(tx, bookingId, from, "cancelled", actorType, userId);
      await enqueueNotification(tx, { type: "booking_cancellation", recipientRef: `user:${booking.userId}`, payload: { bookingId, status: "cancelled" }, idempotencyKey: `booking-cancelled:${bookingId}` });
      logger.info("booking.cancelled", { bookingId, actorType });
      return { ...booking, status: "cancelled" as const, cancellationPolicy: cancellationPolicy() };
    });
  } catch (error) { throw safeBookingError(error); }
}
export async function expireBooking(bookingId: number, actorUserId = 0) {
  const db = await dbOrThrow();
  try {
    return await db.transaction(async (tx: any) => {
      const now = new Date(); const [booking] = await tx.select().from(bookings).where(and(eq(bookings.id, bookingId), lte(bookings.expiresAt, now))).limit(1);
      if (!booking) return false;
      return transitionToExpired(tx, booking, actorUserId, now);
    });
  } catch (error) { throw safeBookingError(error); }
}
export function transitionForTest(from: BookingStatus, to: BookingStatus) { assertTransition(from, to); return to; }
