import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Request } from "express";
import { TRPCError } from "@trpc/server";

const { getDbMock, consumeMock, sendEmailMock } = vi.hoisted(() => ({
  getDbMock: vi.fn(),
  consumeMock: vi.fn(),
  sendEmailMock: vi.fn(),
}));

vi.mock("./db", () => ({ getDb: getDbMock }));
vi.mock("./submissionLimit", () => ({ consumePolicyAllowance: consumeMock }));
vi.mock("./email", () => ({ sendSharedEmail: sendEmailMock }));

import { submitWaitlistRequest, withdrawWaitlistRequest } from "./waitlist";
import { WAITLIST_CONSENT_VERSION } from "../shared/waitlist";

const request = { ip: "192.0.2.8", socket: { remoteAddress: "192.0.2.8" } } as Request;
const payload = {
  name: "Alex Example",
  email: "alex@example.test",
  postalCode: "400001",
  interest: "callback" as const,
  consentVersion: WAITLIST_CONSENT_VERSION,
};

function makeDb(existingRows: Array<{ id: number }> = []) {
  const where = vi.fn(() => ({ limit: vi.fn().mockResolvedValue(existingRows) }));
  const from = vi.fn(() => ({ where }));
  const values = vi.fn(() => ({ $returningId: vi.fn().mockResolvedValue([{ id: 91 }]) }));
  const tx = { insert: vi.fn(() => ({ values })) };
  const updateSet = vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) }));
  const deleteWhere = vi.fn().mockResolvedValue([{ affectedRows: 1 }, undefined]);
  return {
    select: vi.fn(() => ({ from })),
    transaction: vi.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
    update: vi.fn(() => ({ set: updateSet })),
    delete: vi.fn(() => ({ where: deleteWhere })),
    mocks: { where, from, values, tx, updateSet, deleteWhere },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PUBLIC_APP_ORIGIN = "https://avira.example";
  process.env.ADMIN_NOTIFY_EMAILS = "admin-one@example.test; admin-two@example.test";
  process.env.AVIRA_SESSION_SECRET = "test-session-secret-longer-than-thirty-two-characters";
  consumeMock.mockResolvedValue(true);
  sendEmailMock.mockResolvedValue({ accepted: true });
});

describe("M3 waitlist persistence and delivery", () => {
  it("persists a new lead and consent before sending to the user and each admin recipient", async () => {
    const db = makeDb();
    getDbMock.mockResolvedValue(db);
    expect(await submitWaitlistRequest(payload, request)).toEqual({ accepted: true });
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(db.mocks.tx.insert).toHaveBeenCalledTimes(2);
    expect(sendEmailMock).toHaveBeenCalledTimes(3);
    expect(sendEmailMock.mock.calls.map(([message]) => message.to)).toEqual([
      "alex@example.test",
      "admin-one@example.test",
      "admin-two@example.test",
    ]);
  });

  it("returns the same accepted result for duplicate email without sending new email", async () => {
    const db = makeDb([{ id: 91 }]);
    getDbMock.mockResolvedValue(db);
    consumeMock.mockResolvedValue(false);
    expect(await submitWaitlistRequest(payload, request)).toEqual({ accepted: true });
    expect(db.transaction).not.toHaveBeenCalled();
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it("rejects stale consent versions before touching the database", async () => {
    const db = makeDb();
    getDbMock.mockResolvedValue(db);
    await expect(submitWaitlistRequest({ ...payload, consentVersion: "stale-version" }, request))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.select).not.toHaveBeenCalled();
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("stores nothing for a honeypot submission", async () => {
    const db = makeDb();
    getDbMock.mockResolvedValue(db);
    expect(await submitWaitlistRequest({ ...payload, website: "spam" }, request)).toEqual({ accepted: true });
    expect(db.select).not.toHaveBeenCalled();
    expect(db.transaction).not.toHaveBeenCalled();
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it("keeps the lead when both email deliveries fail and exposes failed statuses", async () => {
    const db = makeDb();
    getDbMock.mockResolvedValue(db);
    sendEmailMock.mockResolvedValue({ accepted: false });
    expect(await submitWaitlistRequest(payload, request)).toEqual({ accepted: true });
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(db.mocks.updateSet).toHaveBeenCalledWith({ userEmailStatus: "failed", adminEmailStatus: "failed" });
  });

  it("deletes a valid request only when the withdrawal mutation is called", async () => {
    const db = makeDb();
    getDbMock.mockResolvedValue(db);
    expect(await withdrawWaitlistRequest("a".repeat(43))).toEqual({ deleted: true });
    expect(db.delete).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed withdrawal tokens without touching storage", async () => {
    const db = makeDb();
    getDbMock.mockResolvedValue(db);
    expect(await withdrawWaitlistRequest("bad")).toEqual({ deleted: false });
    expect(db.delete).not.toHaveBeenCalled();
  });
});
