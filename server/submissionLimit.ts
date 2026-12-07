import { createHmac } from "node:crypto";
import { eq, lt, sql } from "drizzle-orm";
import { rateLimitBuckets } from "../drizzle/schema";
import { getDb } from "./db";
import { ENV } from "./_core/env";
import { logger } from "./_core/logger";

export const SUBMISSION_WINDOW_MS = 15 * 60 * 1000;
export const MAX_SUBMISSIONS = 5;
const RETENTION_MS = 24 * 60 * 60 * 1000;
let lastCleanupAt = 0;

export interface SharedLimitStore {
  consume(bucketKey: string, now: number, windowMs: number, maxAttempts: number): Promise<boolean>;
}

/**
 * Atomically serialize updates for a key in MySQL, shared by all app instances.
 * A missing table/DB is an error, never a reason to downgrade to a local limiter.
 */
const databaseStore: SharedLimitStore = {
  async consume(bucketKey, now, windowMs, maxAttempts) {
    const db = await getDb();
    if (!db) throw new Error("Distributed submission limiter is unavailable: database is not configured");

    const timestamp = new Date(now);
    const [allowed] = await db.transaction(async tx => {
      await tx.insert(rateLimitBuckets)
        .values({ bucketKey, attemptCount: 0, windowStartedAt: timestamp })
        .onDuplicateKeyUpdate({ set: { bucketKey: sql`${rateLimitBuckets.bucketKey}` } });

      const [row] = await tx.select().from(rateLimitBuckets)
        .where(eq(rateLimitBuckets.bucketKey, bucketKey))
        .limit(1)
        .for("update");
      if (!row) throw new Error("Distributed submission limiter bucket could not be locked");

      const resetAt = row.windowStartedAt.getTime() + windowMs;
      const expired = resetAt <= now;
      const count = expired ? 0 : row.attemptCount;
      if (count >= maxAttempts) return [false, false] as const;

      await tx.update(rateLimitBuckets).set({
        attemptCount: count + 1,
        windowStartedAt: expired ? timestamp : row.windowStartedAt,
      }).where(eq(rateLimitBuckets.bucketKey, bucketKey));
      return [true, expired] as const;
    });

    // Expired keys are not security state; periodically prune old rows without
    // putting a cleanup query on every request. The limiter itself remains DB-backed.
    if (now - lastCleanupAt > 10 * 60 * 1000) {
      lastCleanupAt = now;
      void db.delete(rateLimitBuckets)
        .where(lt(rateLimitBuckets.windowStartedAt, new Date(now - RETENTION_MS)))
        .catch(error => logger.warn("rate_limit.cleanup_failed", { error }));
    }
    return allowed;
  },
};

function keyedBucket(subject: string): string {
  const secret = ENV.sessionSecret;
  if (!secret) throw new Error("Distributed submission limiter requires AVIRA_SESSION_SECRET for keyed identifiers");
  return createHmac("sha256", secret).update(subject.slice(0, 512)).digest("hex");
}

/** Consume one allowance from shared storage; never falls back to process memory. */
export function consumeSubmissionAllowance(subject: string, now = Date.now()): Promise<boolean> {
  if (!subject || subject.length > 512) throw new Error("Invalid submission limiter subject");
  return databaseStore.consume(keyedBucket(subject), now, SUBMISSION_WINDOW_MS, MAX_SUBMISSIONS);
}

/** Consume a policy-specific allowance in the same shared database store. */
export function consumePolicyAllowance(subject: string, windowMs: number, maxAttempts: number, now = Date.now()): Promise<boolean> {
  if (!subject || subject.length > 512 || !Number.isSafeInteger(windowMs) || windowMs < 1000 || !Number.isSafeInteger(maxAttempts) || maxAttempts < 1) {
    throw new Error("Invalid submission limiter policy");
  }
  return databaseStore.consume(keyedBucket(subject), now, windowMs, maxAttempts);
}

/** Explicit injection point for deterministic tests; production always uses MySQL above. */
export function consumeWithStore(
  store: SharedLimitStore,
  subject: string,
  now = Date.now(),
  windowMs = SUBMISSION_WINDOW_MS,
  maxAttempts = MAX_SUBMISSIONS,
): Promise<boolean> {
  if (!subject || subject.length > 512) throw new Error("Invalid submission limiter subject");
  const secret = ENV.sessionSecret;
  if (!secret) throw new Error("Submission limiter requires AVIRA_SESSION_SECRET for keyed identifiers");
  return store.consume(createHmac("sha256", secret).update(subject).digest("hex"), now, windowMs, maxAttempts);
}
