import { describe, expect, it, vi } from "vitest";
import { buildSharedEmail, sendSharedEmail } from "./email";
import { verifyTotpCode } from "./adminMfa";
import { verifyGoogleIdToken, type GoogleIdentityPayload } from "./googleAuth";

const clientId = "avira-test-client.apps.googleusercontent.com";
const validIdentity: GoogleIdentityPayload = {
  aud: clientId,
  iss: "https://accounts.google.com",
  exp: 2_000_000_000,
  sub: "google-subject-123",
  email: "person@example.test",
  email_verified: true,
  name: "Test Person",
};

describe("M3 Google identity verification", () => {
  it("accepts a verified token with the configured audience and valid claims", async () => {
    const result = await verifyGoogleIdToken("mock-google-token", {
      clientId,
      nowSeconds: 1_900_000_000,
      verifier: async () => validIdentity,
    });
    expect(result).toEqual({ sub: "google-subject-123", email: "person@example.test", name: "Test Person" });
  });

  it.each([
    ["wrong audience", { ...validIdentity, aud: "other-client" }],
    ["wrong issuer", { ...validIdentity, iss: "https://not-google.example" }],
    ["expired token", { ...validIdentity, exp: 1_800_000_000 }],
    ["unverified email", { ...validIdentity, email_verified: false }],
  ])("rejects %s", async (_case, payload) => {
    await expect(verifyGoogleIdToken("mock-google-token", {
      clientId,
      nowSeconds: 1_900_000_000,
      verifier: async () => payload,
    })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("M3 administrator TOTP", () => {
  it("verifies a standard SHA-1 TOTP and rejects reuse of its counter", () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const code = "287082"; // RFC 6238 test secret, counter 1 (59 seconds).
    expect(verifyTotpCode(secret, code, 59_000, -1)).toBe(1);
    expect(verifyTotpCode(secret, code, 59_000, 1)).toBeNull();
  });
});

describe("M3 shared email", () => {
  it("uses fixed subjects and excludes recipient contact data from admin notifications", () => {
    const content = buildSharedEmail({
      kind: "waitlist_admin",
      to: "admin@example.test",
      name: "Alex Example",
      postalCode: "400001",
      interest: "callback",
      adminUrl: "https://avira.example/admin/waitlist",
    });
    expect(content.subject).toBe("New AVIRA waitlist request");
    expect(content.text).toContain("Name: Alex Example");
    expect(content.text).toContain("PIN code: 400001");
    expect(content.text).not.toContain("admin@example.test");
    expect(content.text).not.toContain("Alex@example.test");
  });

  it("returns failure without throwing when delivery is not configured", async () => {
    const result = await sendSharedEmail(
      { kind: "login_code", to: "person@example.test", code: "123456" },
      { env: {}, fetcher: vi.fn() },
    );
    expect(result).toEqual({ accepted: false });
  });

  it("returns failure without throwing on provider errors", async () => {
    const result = await sendSharedEmail(
      { kind: "login_code", to: "person@example.test", code: "123456" },
      {
        env: { PASSWORD_EMAIL_PROVIDER: "resend", RESEND_API_KEY: "test-key", PASSWORD_EMAIL_FROM: "AVIRA <mail@example.test>" },
        fetcher: vi.fn().mockRejectedValue(new Error("network failure")) as typeof fetch,
      },
    );
    expect(result).toEqual({ accepted: false });
  });
});

describe("M3 email-code attempt policy", () => {
  it("caps wrong-code attempts at five and invalidates the code", async () => {
    const { evaluateEmailCodeAttempt } = await import("./emailCodeAuth");
    let attempts = 0;
    let final: ReturnType<typeof evaluateEmailCodeAttempt> | undefined;
    for (let index = 0; index < 5; index += 1) {
      final = evaluateEmailCodeAttempt({ storedHash: "a".repeat(64), suppliedHash: "b".repeat(64), attempts, expiresAtMs: 20_000, nowMs: 10_000 });
      attempts = final.attempts;
    }
    expect(attempts).toBe(5);
    expect(final).toMatchObject({ valid: false, used: true, reason: "wrong_code" });
  });

  it("rejects expired and already-used codes", async () => {
    const { evaluateEmailCodeAttempt } = await import("./emailCodeAuth");
    const matching = "a".repeat(64);
    expect(evaluateEmailCodeAttempt({ storedHash: matching, suppliedHash: matching, attempts: 0, expiresAtMs: 9_999, nowMs: 10_000 }))
      .toMatchObject({ valid: false, used: true, reason: "expired" });
    expect(evaluateEmailCodeAttempt({ storedHash: matching, suppliedHash: matching, attempts: 0, expiresAtMs: 20_000, nowMs: 10_000, alreadyUsed: true }))
      .toMatchObject({ valid: false, used: true, reason: "used" });
  });

  it("accepts a matching code once and marks it consumed", async () => {
    const { evaluateEmailCodeAttempt } = await import("./emailCodeAuth");
    const matching = "a".repeat(64);
    expect(evaluateEmailCodeAttempt({ storedHash: matching, suppliedHash: matching, attempts: 0, expiresAtMs: 20_000, nowMs: 10_000 }))
      .toMatchObject({ valid: true, used: true });
  });
});

describe("M3 Google token failures", () => {
  it("rejects tokens that the official verifier cannot verify", async () => {
    await expect(verifyGoogleIdToken("invalid-token", {
      clientId,
      verifier: async () => { throw new Error("invalid signature"); },
    })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("Email verification switch", () => {
  it("requires verification unless explicitly disabled", async () => {
    const { isEmailVerificationRequired } = await import("./passwordAuth");
    expect(isEmailVerificationRequired({})).toBe(true);
    expect(isEmailVerificationRequired({ EMAIL_VERIFICATION_REQUIRED: "true" })).toBe(true);
    expect(isEmailVerificationRequired({ EMAIL_VERIFICATION_REQUIRED: "garbage" })).toBe(true);
    for (const off of ["false", "FALSE", " 0 ", "off", "no"]) {
      expect(isEmailVerificationRequired({ EMAIL_VERIFICATION_REQUIRED: off })).toBe(false);
    }
  });

  it("does not require Resend settings at startup when verification is off", async () => {
    const { validateEnv } = await import("./_core/env");
    const base = {
      NODE_ENV: "production", AVIRA_SESSION_AUDIENCE: "avira-test", AVIRA_SESSION_SECRET: "s".repeat(32),
      PASSWORD_AUTH_ENABLED: "true", DATABASE_URL: "mysql://x", PUBLIC_APP_ORIGIN: "https://avira.example",
      ADMIN_2FA_ENCRYPTION_KEY: "a".repeat(64),
    } as NodeJS.ProcessEnv;
    expect(() => validateEnv(base)).toThrow(/RESEND_API_KEY/);
    expect(() => validateEnv({ ...base, EMAIL_VERIFICATION_REQUIRED: "false" })).not.toThrow();
  });
});

describe("Shared email failure logging", () => {
  it("logs the HTTP status and Resend error name but never the message body", async () => {
    const { logger } = await import("./_core/logger");
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const body = JSON.stringify({ statusCode: 403, name: "validation_error", message: "You can only send testing emails to owner@example.test" });
    const result = await sendSharedEmail(
      { kind: "verify_email", to: "person@example.test", token: "t".repeat(40), origin: "https://avira.example" },
      {
        env: { PASSWORD_EMAIL_PROVIDER: "resend", RESEND_API_KEY: "test-key", PASSWORD_EMAIL_FROM: "onboarding@resend.dev" },
        fetcher: vi.fn().mockResolvedValue(new Response(body, { status: 403 })) as typeof fetch,
      },
    );
    expect(result).toEqual({ accepted: false });
    expect(warn).toHaveBeenCalledWith("email.delivery_failed", { kind: "verify_email", reason: "provider_rejected", status: 403, providerError: "validation_error" });
    expect(JSON.stringify(warn.mock.calls)).not.toContain("owner@example.test");
    warn.mockRestore();
  });
});
