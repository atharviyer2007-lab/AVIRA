import { randomUUID, createHash } from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { and, asc, eq, lte, or } from "drizzle-orm";
import express, { type Request, type Response } from "express";
import { bookings, partnerApplications, partnerDocuments, privateDocumentAccess, reports, users } from "../drizzle/schema";
import { getDb } from "./db";
import { isFeatureEnabled } from "./_core/featureFlags";
import { sdk } from "./_core/sdk";
import { consumeSubmissionAllowance } from "./submissionLimit";
import { writeAdminAudit } from "./audit";
import { enqueueNotification } from "./notifications";

export type ScanResult = { clean: boolean; engine: string };
export interface MalwareScanner { scan(bytes: Buffer): Promise<ScanResult> }
export class MockMalwareScanner implements MalwareScanner {
  async scan(bytes: Buffer) { return { clean: bytes.length > 0, engine: "mock-test-only" }; }
}
export class ScannerNotConfiguredError extends Error { constructor() { super("Malware scanner is not configured."); } }
export function getMalwareScanner(env: NodeJS.ProcessEnv = process.env): MalwareScanner {
  if ((env.MALWARE_SCANNER ?? "").toLowerCase() === "mock" && env.NODE_ENV !== "production") return new MockMalwareScanner();
  throw new ScannerNotConfiguredError();
}
export interface PrivateObjectStorage {
  put(key: string, bytes: Buffer, mime: string): Promise<void>;
  signedGet(key: string, expiresSeconds: number): Promise<string>;
  delete(key: string): Promise<void>;
}
export class S3PrivateObjectStorage implements PrivateObjectStorage {
  private readonly client: S3Client;
  private readonly bucket: string;
  constructor(env: NodeJS.ProcessEnv = process.env) {
    const region = env.PRIVATE_STORAGE_REGION ?? env.AWS_REGION;
    const bucket = env.PRIVATE_STORAGE_BUCKET;
    if (!region || !bucket || env.PRIVATE_STORAGE_PUBLIC_ACCESS !== "false") throw new Error("Private object storage is not configured safely.");
    this.bucket = bucket;
    this.client = new S3Client({ region });
  }
  async put(key: string, bytes: Buffer, mime: string) { await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: bytes, ContentType: mime, ServerSideEncryption: "AES256", Metadata: { "avira-private": "true" } })); }
  async signedGet(key: string, expiresSeconds: number) { return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseContentType: "application/pdf", ResponseContentDisposition: "attachment; filename=avira-document.pdf", ResponseCacheControl: "no-store" }), { expiresIn: Math.max(30, Math.min(300, expiresSeconds)) }); }
  async delete(key: string) { await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key })); }
}
export function getPrivateObjectStorage(env: NodeJS.ProcessEnv = process.env): PrivateObjectStorage { return new S3PrivateObjectStorage(env); }

const MAX_BYTES = 10 * 1024 * 1024;
export function validatePdfUpload(bytes: Buffer, contentType: string | undefined, fileName: string | undefined): { ok: boolean; reason?: string } {
  if (!bytes.length || bytes.length > MAX_BYTES) return { ok: false, reason: "size" };
  if (contentType?.split(";")[0].trim().toLowerCase() !== "application/pdf") return { ok: false, reason: "mime" };
  if (!fileName || fileName.length > 180 || !/\.pdf$/i.test(fileName) || /[\\/\0]/.test(fileName)) return { ok: false, reason: "extension" };
  if (bytes.length < 8 || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") return { ok: false, reason: "signature" };
  return { ok: true };
}
const privateRouter = express.Router();
function sendError(res: Response, status: number, text: string) { res.status(status).json({ error: text }); }
async function auth(req: Request, res: Response) {
  try { const user = await sdk.authenticateRequest(req); return user ?? null; }
  catch { return null; }
}
async function logAccess(actorUserId: number | null, documentType: "report" | "partner_document", documentId: number, action: "upload" | "download" | "delete", result: "allowed" | "denied" | "failed", requestId: string | undefined) {
  const db = await getDb(); if (!db) return false;
  try { await db.insert(privateDocumentAccess).values({ actorUserId, documentType, documentId, action, result, requestId: requestId?.slice(0, 64) ?? null }); return true; } catch { /* Never fail open because audit storage is unavailable. */ return false; }
}
async function insertAccessLog(tx: any, actorUserId: number, documentType: "report" | "partner_document", documentId: number, action: "upload", requestId: string | undefined) {
  await tx.insert(privateDocumentAccess).values({ actorUserId, documentType, documentId, action, result: "allowed", requestId: requestId?.slice(0, 64) ?? null });
}
function disabled(flag: "REPORTS_ENABLED" | "PARTNER_DOCS_ENABLED", res: Response) { if (isFeatureEnabled(flag)) return false; sendError(res, 404, "Not found."); return true; }

privateRouter.post("/reports/:bookingId", express.raw({ type: "application/pdf", limit: MAX_BYTES }), async (req, res) => {
  if (disabled("REPORTS_ENABLED", res)) return;
  const user = await auth(req, res); if (!user) return sendError(res, 401, "Authentication required.");
  if (user.role !== "admin") return sendError(res, 403, "Administrator access required."); // No partner-to-lab assignment mapping exists yet.
  if (!await consumeSubmissionAllowance(`private-report-upload:${user.id}`)) return sendError(res, 429, "Please retry later.");
  const bookingId = Number(req.params.bookingId); const db = await getDb();
  if (!Number.isSafeInteger(bookingId) || bookingId < 1 || !db) return sendError(res, 404, "Booking not found.");
  const [booking] = await db.select({ id: bookings.id, userId: bookings.userId }).from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking) return sendError(res, 404, "Booking not found.");
  const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const validation = validatePdfUpload(bytes, req.header("content-type"), req.header("x-file-name"));
  if (!validation.ok) { await logAccess(user.id, "report", bookingId, "upload", "denied", res.locals.requestId); return sendError(res, validation.reason === "size" ? 413 : 415, "Invalid document."); }
  let scanner: MalwareScanner; let storage: PrivateObjectStorage;
  try { scanner = getMalwareScanner(); storage = getPrivateObjectStorage(); }
  catch { await logAccess(user.id, "report", bookingId, "upload", "failed", res.locals.requestId); return sendError(res, 503, "Private document service is not configured."); }
  let reportId = 0; let key = `reports/${randomUUID()}.pdf`;
  try {
    const scan = await scanner.scan(bytes);
    if (!scan.clean) { await logAccess(user.id, "report", bookingId, "upload", "denied", res.locals.requestId); return sendError(res, 422, "Document could not be accepted."); }
    await storage.put(key, bytes, "application/pdf");
    const checksum = createHash("sha256").update(bytes).digest("hex");
    const retainDays = Math.max(30, Math.min(3650, Number(process.env.REPORT_RETENTION_DAYS ?? 365)));
    await db.transaction(async (tx: any) => {
      const [inserted] = await tx.insert(reports).values({ bookingId, userId: booking.userId, storageKey: key, mime: "application/pdf", size: bytes.length, checksum, uploadedBy: user.id, status: "clean", retainUntil: new Date(Date.now() + retainDays * 86_400_000) }).$returningId();
      reportId = inserted.id;
      await insertAccessLog(tx, user.id, "report", reportId, "upload", res.locals.requestId);
      await enqueueNotification(tx, { type: "report_ready", recipientRef: `user:${booking.userId}`, payload: { reportId, status: "ready" }, idempotencyKey: `report-ready:${reportId}` });
    });
    return res.status(201).json({ id: reportId, status: "clean" });
  } catch {
    try { await storage.delete(key); } catch { /* Cleanup is retried by retention reconciliation. */ }
    await logAccess(user.id, "report", reportId || bookingId, "upload", "failed", res.locals.requestId);
    return sendError(res, 503, "Document upload failed safely.");
  }
});

privateRouter.get("/reports/:id/download", async (req, res) => {
  if (disabled("REPORTS_ENABLED", res)) return;
  const user = await auth(req, res); if (!user) return sendError(res, 401, "Authentication required.");
  if (!await consumeSubmissionAllowance(`private-report-download:${user.id}`)) return sendError(res, 429, "Please retry later.");
  const id = Number(req.params.id); const db = await getDb();
  if (!Number.isSafeInteger(id) || !db) return sendError(res, 404, "Document not found.");
  const [row] = await db.select().from(reports).where(eq(reports.id, id)).limit(1);
  if (!row) return sendError(res, 404, "Document not found.");
  const allowed = row.status === "clean" && (user.role === "admin" || row.userId === user.id);
  if (!allowed) { await logAccess(user.id, "report", id, "download", "denied", res.locals.requestId); return sendError(res, 404, "Document not found."); }
  try { const url = await getPrivateObjectStorage().signedGet(row.storageKey, 120); if (!await logAccess(user.id, "report", id, "download", "allowed", res.locals.requestId)) return sendError(res, 503, "Document access logging is unavailable."); res.setHeader("Cache-Control", "no-store"); return res.json({ url, expiresIn: 120 }); }
  catch { await logAccess(user.id, "report", id, "download", "failed", res.locals.requestId); return sendError(res, 503, "Private document service is not configured."); }
});

privateRouter.post("/partner-documents", express.raw({ type: "application/pdf", limit: MAX_BYTES }), async (req, res) => {
  if (disabled("PARTNER_DOCS_ENABLED", res)) return;
  const user = await auth(req, res); if (!user) return sendError(res, 401, "Authentication required.");
  if (!await consumeSubmissionAllowance(`partner-document-upload:${user.id}`)) return sendError(res, 429, "Please retry later.");
  const db = await getDb(); if (!db) return sendError(res, 503, "Document service unavailable.");
  const [application] = await db.select().from(partnerApplications).where(eq(partnerApplications.userId, user.id)).limit(1);
  if (!application || application.status !== "approved") return sendError(res, 403, "Approved partner account required.");
  const valid = validatePdfUpload(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), req.header("content-type"), req.header("x-file-name"));
  if (!valid.ok) { await logAccess(user.id, "partner_document", application.id, "upload", "denied", res.locals.requestId); return sendError(res, valid.reason === "size" ? 413 : 415, "Invalid document."); }
  const type = String(req.query.type ?? "other_credential");
  if (!["nabl_certificate", "laboratory_licence", "identity_document", "other_credential"].includes(type)) return sendError(res, 400, "Unsupported document type.");
  let storage: PrivateObjectStorage; let scanner: MalwareScanner;
  try { storage = getPrivateObjectStorage(); scanner = getMalwareScanner(); } catch { await logAccess(user.id, "partner_document", application.id, "upload", "failed", res.locals.requestId); return sendError(res, 503, "Private document service is not configured."); }
  const bytes = req.body as Buffer; const key = `partner-documents/${application.id}/${randomUUID()}.pdf`;
  try {
    if (!(await scanner.scan(bytes)).clean) { await logAccess(user.id, "partner_document", application.id, "upload", "denied", res.locals.requestId); return sendError(res, 422, "Document could not be accepted."); }
    await storage.put(key, bytes, "application/pdf");
    const [inserted] = await db.transaction(async (tx: any) => {
      const [created] = await tx.insert(partnerDocuments).values({ partnerId: application.id, documentType: type as any, storageKey: key, mime: "application/pdf", size: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex"), status: "submitted" }).$returningId();
      await insertAccessLog(tx, user.id, "partner_document", created.id, "upload", res.locals.requestId);
      return [created];
    });
    return res.status(201).json({ id: inserted.id, status: "submitted" });
  } catch {
    try { await storage.delete(key); } catch { /* Reconciliation required if object delete fails. */ }
    await logAccess(user.id, "partner_document", application.id, "upload", "failed", res.locals.requestId);
    return sendError(res, 503, "Document upload failed safely.");
  }
});

privateRouter.get("/partner-documents/:id/download", async (req, res) => {
  if (disabled("PARTNER_DOCS_ENABLED", res)) return;
  const user = await auth(req, res); if (!user) return sendError(res, 401, "Authentication required.");
  if (!await consumeSubmissionAllowance(`partner-document-download:${user.id}`)) return sendError(res, 429, "Please retry later.");
  const id = Number(req.params.id); const db = await getDb(); if (!Number.isSafeInteger(id) || !db) return sendError(res, 404, "Document not found.");
  const [row] = await db.select().from(partnerDocuments).where(eq(partnerDocuments.id, id)).limit(1);
  if (!row) return sendError(res, 404, "Document not found.");
  const [owner] = await db.select({ userId: partnerApplications.userId }).from(partnerApplications).where(eq(partnerApplications.id, row.partnerId)).limit(1);
  const allowed = user.role === "admin" || owner?.userId === user.id;
  if (!allowed) { await logAccess(user.id, "partner_document", id, "download", "denied", res.locals.requestId); return sendError(res, 404, "Document not found."); }
  try { const url = await getPrivateObjectStorage().signedGet(row.storageKey, 120); if (!await logAccess(user.id, "partner_document", id, "download", "allowed", res.locals.requestId)) return sendError(res, 503, "Document access logging is unavailable."); res.setHeader("Cache-Control", "no-store"); return res.json({ url, expiresIn: 120 }); }
  catch { await logAccess(user.id, "partner_document", id, "download", "failed", res.locals.requestId); return sendError(res, 503, "Private document service is not configured."); }
});

export function createPrivateDocumentRouter() { return privateRouter; }

/** Scheduler entry point; deletion_pending rows are retried after crashes or storage errors. */
export async function deleteExpiredReports(limit = 50, now = new Date()) {
  if (!isFeatureEnabled("REPORTS_ENABLED")) return { skipped: true, selected: 0, deleted: 0, failed: 0 };
  const db = await getDb(); if (!db) throw new Error("Report retention store unavailable.");
  const storage = getPrivateObjectStorage();
  const batch = await db.transaction(async (tx: any) => {
    const rows = await tx.select({ id: reports.id, storageKey: reports.storageKey }).from(reports).where(and(eq(reports.legalHold, false), lte(reports.retainUntil, now), or(eq(reports.status, "clean"), eq(reports.status, "deletion_pending")))).orderBy(asc(reports.retainUntil)).limit(Math.max(1, Math.min(limit, 100))).for("update");
    for (const row of rows) await tx.update(reports).set({ status: "deletion_pending" }).where(and(eq(reports.id, row.id), or(eq(reports.status, "clean"), eq(reports.status, "deletion_pending"))));
    return rows;
  });
  let deleted = 0; let failed = 0;
  for (const row of batch) {
    try {
      await storage.delete(row.storageKey);
      await db.update(reports).set({ status: "deleted" }).where(and(eq(reports.id, row.id), eq(reports.status, "deletion_pending")));
      await logAccess(null, "report", row.id, "delete", "allowed", undefined); deleted++;
    } catch {
      await logAccess(null, "report", row.id, "delete", "failed", undefined); failed++;
    }
  }
  return { skipped: false, selected: batch.length, deleted, failed };
}
