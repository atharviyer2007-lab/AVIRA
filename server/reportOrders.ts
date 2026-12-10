import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import express, { type Request, type Response } from "express";
import { reportOrderFiles, reportOrders, users } from "../drizzle/schema";
import { getDb } from "./db";
import { sdk } from "./_core/sdk";
import { writeAdminAudit } from "./audit";
import { consumePolicyAllowance } from "./submissionLimit";

export const MAX_REPORT_BYTES = 5 * 1024 * 1024;
const MAX_AMOUNT_MINOR = 1_000_000 * 100;
const WINDOW_MS = 15 * 60 * 1000;

export function parseAmountMinor(value: string): number | null {
  const text = value.trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return null;
  const minor = Math.round(Number(text) * 100);
  return minor > 0 && minor <= MAX_AMOUNT_MINOR ? minor : null;
}

export function normalizeUtr(value: string): string | null {
  const text = value.trim().toUpperCase();
  return /^[A-Z0-9]{8,30}$/.test(text) ? text : null;
}

export function validateReportPdf(bytes: Buffer, fileName: string): string | null {
  if (!bytes.length || bytes.length > MAX_REPORT_BYTES) return "The PDF must be between 1 byte and 5 MB.";
  if (!fileName || fileName.length > 180 || !/\.pdf$/i.test(fileName) || /[\\/\0]/.test(fileName)) return "Use a file name ending in .pdf.";
  if (bytes.length < 8 || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") return "That file is not a valid PDF.";
  return null;
}

export function getUpiInfo(env: NodeJS.ProcessEnv = process.env) {
  const upiId = (env.REPORT_UPI_ID ?? "").trim();
  const valid = /^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,64}$/.test(upiId);
  return { configured: valid, upiId: valid ? upiId : "", upiName: (env.REPORT_UPI_NAME ?? "AVIRA").trim().slice(0, 60) || "AVIRA" };
}

function errorCode(error: unknown): string | undefined {
  const value = error as { code?: string; cause?: { code?: string } } | null;
  return value?.code ?? value?.cause?.code;
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Reports are temporarily unavailable." });
  return db;
}

async function allowance(subject: string, max: number) {
  let ok: boolean;
  try { ok = await consumePolicyAllowance(subject, WINDOW_MS, max); }
  catch { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Reports are temporarily unavailable." }); }
  if (!ok) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many attempts. Please try again later." });
}

export async function listMyReports(userId: number) {
  const db = await requireDb();
  const rows = await db.select({
    id: reportOrders.id, title: reportOrders.title, fileSize: reportOrders.fileSize, amountMinor: reportOrders.amountMinor,
    status: reportOrders.status, utr: reportOrders.utr, reviewNote: reportOrders.reviewNote, createdAt: reportOrders.createdAt,
  }).from(reportOrders).where(eq(reportOrders.userId, userId)).orderBy(desc(reportOrders.createdAt)).limit(100);
  return rows.map(row => ({ ...row, reviewNote: row.status === "rejected" ? row.reviewNote : null }));
}

export async function submitReportUtr(userId: number, input: { orderId: number; utr: string }) {
  const utr = normalizeUtr(input.utr);
  if (!utr) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter the UPI transaction reference (UTR): 8 to 30 letters or numbers." });
  await allowance(`report-utr:${userId}`, 10);
  const db = await requireDb();
  const [order] = await db.select({ userId: reportOrders.userId, status: reportOrders.status }).from(reportOrders).where(eq(reportOrders.id, input.orderId)).limit(1);
  if (!order || order.userId !== userId) throw new TRPCError({ code: "NOT_FOUND", message: "Report not found." });
  if (order.status !== "awaiting_payment" && order.status !== "rejected") throw new TRPCError({ code: "BAD_REQUEST", message: "This report is not waiting for a payment reference." });
  try {
    await db.update(reportOrders).set({ status: "pending_review", utr, utrSubmittedAt: new Date(), reviewNote: null }).where(eq(reportOrders.id, input.orderId));
  } catch (error) {
    if (errorCode(error) === "ER_DUP_ENTRY") throw new TRPCError({ code: "BAD_REQUEST", message: "This payment reference has already been used." });
    throw error;
  }
  return { status: "pending_review" as const };
}

export async function listReportsForAdmin() {
  const db = await requireDb();
  return db.select({
    id: reportOrders.id, title: reportOrders.title, fileName: reportOrders.fileName, fileSize: reportOrders.fileSize, amountMinor: reportOrders.amountMinor,
    status: reportOrders.status, utr: reportOrders.utr, utrSubmittedAt: reportOrders.utrSubmittedAt, reviewNote: reportOrders.reviewNote,
    createdAt: reportOrders.createdAt, customerEmail: users.email, customerName: users.name,
  }).from(reportOrders).innerJoin(users, eq(users.id, reportOrders.userId)).orderBy(desc(reportOrders.createdAt)).limit(200);
}

export async function reviewReportPayment(adminId: number, input: { orderId: number; decision: "approve" | "reject"; note?: string }) {
  const db = await requireDb();
  await db.transaction(async tx => {
    const [order] = await tx.select({ status: reportOrders.status }).from(reportOrders).where(eq(reportOrders.id, input.orderId)).limit(1).for("update");
    if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Report not found." });
    if (order.status !== "pending_review") throw new TRPCError({ code: "BAD_REQUEST", message: "Only payments awaiting review can be approved or rejected." });
    const approve = input.decision === "approve";
    await tx.update(reportOrders).set({ status: approve ? "paid" : "rejected", reviewedByUserId: adminId, reviewedAt: new Date(), reviewNote: approve ? null : (input.note?.trim() || "Payment could not be confirmed.") }).where(eq(reportOrders.id, input.orderId));
    await writeAdminAudit(tx, { actorUserId: adminId, action: approve ? "report_order.approve" : "report_order.reject", entityType: "report_order", entityId: input.orderId });
  });
  return { ok: true as const };
}

export async function deleteReportOrder(adminId: number, orderId: number) {
  const db = await requireDb();
  await db.transaction(async tx => {
    const [order] = await tx.select({ id: reportOrders.id }).from(reportOrders).where(eq(reportOrders.id, orderId)).limit(1);
    if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Report not found." });
    await tx.delete(reportOrders).where(eq(reportOrders.id, orderId));
    await writeAdminAudit(tx, { actorUserId: adminId, action: "report_order.delete", entityType: "report_order", entityId: orderId });
  });
  return { ok: true as const };
}

function sendError(res: Response, status: number, text: string) { res.status(status).json({ error: text }); }
async function authenticate(req: Request) {
  try { return (await sdk.authenticateRequest(req)) ?? null; } catch { return null; }
}
function decodeHeader(req: Request, name: string): string {
  const raw = req.header(name);
  if (!raw) return "";
  try { return decodeURIComponent(raw); } catch { return ""; }
}

const router = express.Router();

// Admin uploads a PDF (raw body) for a verified customer. Metadata travels in URI-encoded headers.
router.post("/", express.raw({ type: "application/pdf", limit: "5mb" }), async (req, res) => {
  const admin = await authenticate(req);
  if (!admin || admin.role !== "admin") return sendError(res, 403, "Administrator access required.");
  if (!Buffer.isBuffer(req.body)) return sendError(res, 400, "Upload a PDF file.");
  const email = decodeHeader(req, "x-report-email").trim().toLowerCase();
  const title = decodeHeader(req, "x-report-title").trim();
  const fileName = decodeHeader(req, "x-file-name").trim();
  const amountMinor = parseAmountMinor(decodeHeader(req, "x-report-amount"));
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 320) return sendError(res, 400, "Enter the customer's email address.");
  if (title.length < 3 || title.length > 200) return sendError(res, 400, "Enter a report title of 3 to 200 characters.");
  if (!amountMinor) return sendError(res, 400, "Enter a price in rupees greater than 0.");
  const invalid = validateReportPdf(req.body, fileName);
  if (invalid) return sendError(res, 400, invalid);
  try {
    if (!await consumePolicyAllowance(`report-upload:${admin.id}`, WINDOW_MS, 30)) return sendError(res, 429, "Too many uploads. Please try again later.");
    const db = await getDb();
    if (!db) return sendError(res, 503, "Reports are temporarily unavailable.");
    const [customer] = await db.select({ id: users.id, emailVerifiedAt: users.emailVerifiedAt }).from(users).where(eq(users.emailCanonical, email)).limit(1);
    if (!customer || !customer.emailVerifiedAt) return sendError(res, 404, "No verified AVIRA account exists for that email. Ask the customer to sign up and verify first.");
    const bytes: Buffer = req.body;
    const id = await db.transaction(async tx => {
      const [created] = await tx.insert(reportOrders).values({ userId: customer.id, title, fileName, fileSize: bytes.length, amountMinor, createdByUserId: admin.id }).$returningId();
      await tx.insert(reportOrderFiles).values({ orderId: created.id, content: bytes, sha256: createHash("sha256").update(bytes).digest("hex") });
      await writeAdminAudit(tx, { actorUserId: admin.id, action: "report_order.create", entityType: "report_order", entityId: created.id });
      return created.id;
    });
    res.status(201).json({ id });
  } catch {
    sendError(res, 503, "The report could not be saved. Please try again.");
  }
});

// Customers download only their own approved reports; administrators can preview any report.
router.get("/:id/download", async (req, res) => {
  const user = await authenticate(req);
  if (!user) return sendError(res, 401, "Sign in to download this report.");
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return sendError(res, 404, "Report not found.");
  try {
    const db = await getDb();
    if (!db) return sendError(res, 503, "Reports are temporarily unavailable.");
    const [order] = await db.select({ userId: reportOrders.userId, status: reportOrders.status }).from(reportOrders).where(eq(reportOrders.id, id)).limit(1);
    const isAdmin = user.role === "admin";
    if (!order || (order.userId !== user.id && !isAdmin)) return sendError(res, 404, "Report not found.");
    if (!isAdmin && order.status !== "paid") return sendError(res, 402, "Payment must be approved before download.");
    const [file] = await db.select({ content: reportOrderFiles.content }).from(reportOrderFiles).where(eq(reportOrderFiles.orderId, id)).limit(1);
    if (!file) return sendError(res, 404, "Report not found.");
    res.status(200);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="avira-report-${id}.pdf"`);
    res.setHeader("Content-Length", String(file.content.length));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.end(file.content);
  } catch {
    sendError(res, 503, "Reports are temporarily unavailable.");
  }
});

export function createReportOrderRouter() { return router; }
