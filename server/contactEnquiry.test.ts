import { describe, expect, it } from "vitest";
import { contactEnquiryInput } from "./avira";
import { consumeWithStore, type SharedLimitStore } from "./submissionLimit";

process.env.AVIRA_SESSION_SECRET ??= "test-only-session-secret-for-limiter-32";
const valid = { kind: "contact" as const, name: "Asha Rao", email: "asha@example.com", topic: "General enquiry", message: "Please share more information about the preview.", consent: true as const, website: "" };

describe("contact enquiry safeguards", () => {
  it("accepts valid input through the exported production schema", () => expect(contactEnquiryInput.safeParse(valid).success).toBe(true));
  it("rejects invalid and overlong input", () => {
    expect(contactEnquiryInput.safeParse({ ...valid, name: "A", email: "not-an-email", topic: "", message: "short", consent: false }).success).toBe(false);
    expect(contactEnquiryInput.safeParse({ ...valid, message: "x".repeat(801) }).success).toBe(false);
  });
  it("rejects control characters and the honeypot", () => {
    expect(contactEnquiryInput.safeParse({ ...valid, message: "valid message\u0000" }).success).toBe(false);
    expect(contactEnquiryInput.safeParse({ ...valid, website: "bot" }).success).toBe(false);
  });
  it("blocks the sixth submission in the same rate-limit window", async () => {
    const store = { count: 0, consume: async (_key: string, _now: number, _window: number, max: number) => ++store.count <= max } as SharedLimitStore & { count: number };
    const results = await Promise.all(Array.from({ length: 6 }, () => consumeWithStore(store, "contact-test", 1_700_000_000_000, 900_000, 5)));
    expect(results.filter(Boolean)).toHaveLength(5); expect(results.at(-1)).toBe(false);
  });
});
