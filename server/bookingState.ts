import { TRPCError } from "@trpc/server";

export const bookingStatuses = ["requested", "slot_reserved", "payment_pending", "confirmed", "sample_collected", "report_ready", "cancelled", "failed", "expired"] as const;
export type BookingStatus = typeof bookingStatuses[number];
export type BookingActor = "user" | "admin" | "system";

const transitions: Record<BookingStatus, readonly BookingStatus[]> = {
  requested: ["slot_reserved", "cancelled", "failed", "expired"],
  slot_reserved: ["payment_pending", "cancelled", "expired", "failed"],
  payment_pending: ["confirmed", "cancelled", "expired", "failed"],
  confirmed: ["sample_collected", "cancelled"],
  sample_collected: ["report_ready"],
  report_ready: [], cancelled: [], failed: [], expired: [],
};

export function canTransition(from: BookingStatus, to: BookingStatus) { return transitions[from].includes(to); }
export function assertTransition(from: BookingStatus, to: BookingStatus) {
  if (!canTransition(from, to)) throw new TRPCError({ code: "BAD_REQUEST", message: `Booking cannot move from ${from} to ${to}.` });
}
export function cancellationPolicy(env: NodeJS.ProcessEnv = process.env) {
  return env.CANCELLATION_POLICY?.trim() || "CANCELLATION_POLICY_NOT_CONFIGURED — cancellation terms require owner configuration before production use.";
}
export function isReservationHeld(status: BookingStatus) { return ["slot_reserved", "payment_pending", "confirmed"].includes(status); }
export function isCancellationAllowed(status: BookingStatus) { return ["requested", "slot_reserved", "payment_pending", "confirmed"].includes(status); }
