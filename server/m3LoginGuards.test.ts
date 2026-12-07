import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";

const { getDbMock, allowanceMock, sendEmailMock } = vi.hoisted(() => ({
  getDbMock: vi.fn(),
  allowanceMock: vi.fn(),
  sendEmailMock: vi.fn(),
}));

vi.mock("./db", () => ({ getDb: getDbMock }));
vi.mock("./submissionLimit", () => ({ consumePolicyAllowance: allowanceMock }));
vi.mock("./passwordAuth", () => ({
  normalizeEmail: (value: string) => value.trim().toLowerCase(),
  assertPasswordAuthEnabled: () => undefined,
}));
vi.mock("./email", () => ({ sendSharedEmail: sendEmailMock }));

import { requestEmailLoginCode } from "./emailCodeAuth";
import { loginWithGoogle } from "./googleAuth";

const admin = {
  id: 7,
  openId: "google_subject_admin",
  role: "admin",
  email: "admin@example.test",
  emailCanonical: "admin@example.test",
  emailVerifiedAt: new Date(),
  name: "Admin",
  loginMethod: "google",
  sessionVersion: 1,
};

function dbForAdmin() {
  const limit = vi.fn().mockResolvedValue([admin]);
  const where = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ where }));
  return { select: vi.fn(() => ({ from })) };
}

const req = { ip: "192.0.2.25", socket: { remoteAddress: "192.0.2.25" } } as Request;

beforeEach(() => {
  vi.clearAllMocks();
  process.env.GOOGLE_CLIENT_ID = "avira-test-client.apps.googleusercontent.com";
  process.env.AVIRA_SESSION_SECRET = "test-session-secret-longer-than-thirty-two-characters";
  allowanceMock.mockResolvedValue(true);
  sendEmailMock.mockResolvedValue({ accepted: true });
  getDbMock.mockResolvedValue(dbForAdmin());
});

describe("M3 customer login role isolation", () => {
  it("does not issue an email code to an administrator account", async () => {
    expect(await requestEmailLoginCode("admin@example.test", req)).toEqual({ accepted: true });
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it("does not issue a Google session to an administrator account", async () => {
    const res = { cookie: vi.fn() } as unknown as Response;
    await expect(loginWithGoogle("mock-token", req, res, async () => ({
      aud: process.env.GOOGLE_CLIENT_ID,
      iss: "accounts.google.com",
      exp: 2_000_000_000,
      sub: "subject-admin",
      email: "admin@example.test",
      email_verified: true,
    }))).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(res.cookie).not.toHaveBeenCalled();
  });
});
