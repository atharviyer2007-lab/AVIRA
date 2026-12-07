export const WAITLIST_CONSENT_VERSION = "waitlist-v1-2026-12-07";
export const WAITLIST_CONSENT_TEXT =
  "I agree that AVIRA may use my name, email address, PIN code and selected interest to manage this request and contact me about it. I can withdraw and delete my request using the private link sent by email.";

export const WAITLIST_INTERESTS = [
  "service_updates",
  "callback",
  "location_updates",
] as const;

export type WaitlistInterest = (typeof WAITLIST_INTERESTS)[number];

export const WAITLIST_INTEREST_LABELS: Record<WaitlistInterest, string> = {
  service_updates: "Updates about AVIRA service availability",
  callback: "Request a callback about the service",
  location_updates: "Updates about future location availability",
};
