import { and, desc, eq, isNull } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { bookings, consentRecords, customerAddresses, customerProfiles, notificationPreferences, partnerApplications, payments, privacyRequests, bookingRequests, reports, users } from "../drizzle/schema";
import { getDb } from "./db";
import { writeAdminAudit } from "./audit";

export async function recordConsent(userId: number, input: { category: "privacy_notice" | "data_processing"; noticeVersion: string }) {
  if (!/^v[0-9]{1,4}(?:\.[0-9]{1,4})?$/.test(input.noticeVersion)) throw new TRPCError({ code: "BAD_REQUEST", message: "A valid notice version is required." });
  const db = await getDb(); if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Privacy preferences are unavailable." });
  const now = new Date();
  await db.transaction(async tx => {
    await tx.insert(consentRecords).values({ userId, category: input.category, noticeVersion: input.noticeVersion, status: "granted", occurredAt: now });
    await writeAdminAudit(tx, { actorUserId: userId, action: "consent:granted", entityType: "consent", entityId: userId });
  });
  return { recorded: true, occurredAt: now };
}

export async function withdrawConsents(userId: number, noticeVersion: string) {
  if (!/^v[0-9]{1,4}(?:\.[0-9]{1,4})?$/.test(noticeVersion)) throw new TRPCError({ code: "BAD_REQUEST", message: "A valid notice version is required." });
  const db = await getDb(); if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Privacy preferences are unavailable." });
  const now = new Date();
  await db.transaction(async tx => {
    const [prefs] = await tx.select().from(notificationPreferences).where(eq(notificationPreferences.userId, userId)).limit(1).for("update");
    await tx.insert(notificationPreferences).values({ userId, emailServiceEnabled: false, emailMarketingEnabled: false, consentVersion: noticeVersion, consentedAt: prefs?.consentedAt ?? null, withdrawnAt: now }).onDuplicateKeyUpdate({ set: { emailServiceEnabled: false, emailMarketingEnabled: false, consentVersion: noticeVersion, withdrawnAt: now } });
    await tx.update(customerProfiles).set({ marketingConsent: false, marketingConsentedAt: null }).where(eq(customerProfiles.userId, userId));
    for (const category of ["email_service", "email_marketing", "data_processing"] as const) {
      await tx.insert(consentRecords).values({ userId, category, noticeVersion, status: "withdrawn", occurredAt: now });
    }
    await writeAdminAudit(tx, { actorUserId: userId, action: "consent:withdrawn", entityType: "consent", entityId: userId });
  });
  return { withdrawn: true, occurredAt: now };
}

/** Export only the authenticated user's records. Health-report bytes and storage keys are never returned. */
export async function exportMyData(userId: number) {
  const db = await getDb(); if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Data export is unavailable." });
  const [user] = await db.select({ id: users.id, name: users.name, email: users.email, createdAt: users.createdAt }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "Account not found." });
  const [profile, addresses, requests, userBookings, userPayments, partner, consents, reportMetadata] = await Promise.all([
    db.select({ fullName: customerProfiles.fullName, phone: customerProfiles.phone, preferredCity: customerProfiles.preferredCity, marketingConsent: customerProfiles.marketingConsent, updatedAt: customerProfiles.updatedAt }).from(customerProfiles).where(eq(customerProfiles.userId, userId)).limit(1),
    db.select({ label: customerAddresses.label, line1: customerAddresses.line1, line2: customerAddresses.line2, city: customerAddresses.city, state: customerAddresses.state, postalCode: customerAddresses.postalCode, createdAt: customerAddresses.createdAt }).from(customerAddresses).where(and(eq(customerAddresses.userId, userId), isNull(customerAddresses.deletedAt))),
    db.select({ itemType: bookingRequests.itemType, itemSlug: bookingRequests.itemSlug, itemName: bookingRequests.itemName, city: bookingRequests.city, status: bookingRequests.status, createdAt: bookingRequests.createdAt }).from(bookingRequests).where(eq(bookingRequests.userId, userId)).orderBy(desc(bookingRequests.createdAt)).limit(1000),
    db.select({ id: bookings.id, testSlug: bookings.testSlug, status: bookings.status, priceInrSnapshot: bookings.priceInrSnapshot, priceVerifiedAt: bookings.priceVerifiedAt, createdAt: bookings.createdAt, updatedAt: bookings.updatedAt }).from(bookings).where(eq(bookings.userId, userId)).orderBy(desc(bookings.createdAt)).limit(1000),
    db.select({ bookingId: payments.bookingId, amountMinor: payments.amountMinor, currency: payments.currency, status: payments.status, createdAt: payments.createdAt, updatedAt: payments.updatedAt }).from(payments).where(eq(payments.userId, userId)).orderBy(desc(payments.createdAt)).limit(1000),
    db.select({ organisationName: partnerApplications.organisationName, businessEmail: partnerApplications.businessEmail, city: partnerApplications.city, servicesOverview: partnerApplications.servicesOverview, status: partnerApplications.status, createdAt: partnerApplications.createdAt, updatedAt: partnerApplications.updatedAt }).from(partnerApplications).where(eq(partnerApplications.userId, userId)).limit(1),
    db.select({ category: consentRecords.category, noticeVersion: consentRecords.noticeVersion, status: consentRecords.status, occurredAt: consentRecords.occurredAt }).from(consentRecords).where(eq(consentRecords.userId, userId)).orderBy(desc(consentRecords.occurredAt)).limit(2000),
    db.select({ bookingId: reports.bookingId, status: reports.status, mime: reports.mime, size: reports.size, createdAt: reports.createdAt, retainUntil: reports.retainUntil }).from(reports).where(eq(reports.userId, userId)).orderBy(desc(reports.createdAt)).limit(1000),
  ]);
  return { exportedAt: new Date().toISOString(), user, profile: profile[0] ?? null, addresses, requests, bookings: userBookings, payments: userPayments, partnerApplication: partner[0] ?? null, consentHistory: consents, reportMetadata };
}

export async function createPrivacyRequest(userId: number, requestType: "export" | "deletion") {
  const db = await getDb(); if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Privacy request service is unavailable." });
  return db.transaction(async tx => {
    const [pending] = await tx.select({ id: privacyRequests.id }).from(privacyRequests).where(and(eq(privacyRequests.userId, userId), eq(privacyRequests.requestType, requestType), eq(privacyRequests.status, "pending"))).limit(1);
    if (pending) return { id: pending.id, alreadyPending: true };
    const [created] = await tx.insert(privacyRequests).values({ userId, requestType, status: "pending", noteCode: requestType === "deletion" ? "retention_and_legal_review_required" : "owner_export_available" }).$returningId();
    await writeAdminAudit(tx, { actorUserId: userId, action: `privacy_request:${requestType}`, entityType: "privacy_request", entityId: created.id });
    return { id: created.id, alreadyPending: false };
  });
}

export async function listMyPrivacyRequests(userId: number) {
  const db = await getDb(); if (!db) return [];
  return db.select({ id: privacyRequests.id, requestType: privacyRequests.requestType, status: privacyRequests.status, noteCode: privacyRequests.noteCode, createdAt: privacyRequests.createdAt, completedAt: privacyRequests.completedAt }).from(privacyRequests).where(eq(privacyRequests.userId, userId)).orderBy(desc(privacyRequests.createdAt)).limit(100);
}
