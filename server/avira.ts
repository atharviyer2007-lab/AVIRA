import { and, asc, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { adminAuditLog, bookingRequests, catalogueTests, consentRecords, customerAddresses, customerProfiles, enquiries, healthPackages, testContent, labLocations, labs, labSlots, labTests, partnerApplications, partnerLocations, partnerServices, partnerDocuments, partnerDocumentReviews, privateDocumentAccess, users } from "../drizzle/schema";
import { getDb } from "./db";
import { consumeSubmissionAllowance } from "./submissionLimit";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { requireOwnedApprovedPartner } from "./partnerAccess";
import { writeAdminAudit } from "./audit";
import { logger } from "./_core/logger";
import { isFeatureEnabled } from "./_core/featureFlags";
import { getLabProvider, publicPrice } from "./labProvider";
import { cancelBooking, createBooking, expireBooking, expireStaleHoldsForSlots, listMyBookings } from "./booking";
import { createPaymentOrder, listMyPayments, verifyPayment, simulateMockPayment, listAdminPayments, requestRefund, assertPaymentsEnabled } from "./payments";
import { getMyEmailPreferences, updateEmailPreferences } from "./notifications";
import { enqueueNotification } from "./notifications";
import { createPrivacyRequest, exportMyData, listMyPrivacyRequests, recordConsent, withdrawConsents } from "./privacy";

const slugSchema = z.string().trim().min(2).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use a lowercase slug with hyphens.");
const dbOrThrow = async () => {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The AVIRA database is not available." });
  return db;
};
const enforceSubmissionLimit = async (subject: string, message: string) => {
  try {
    if (!await consumeSubmissionAllowance(subject)) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message });
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Submission protection is temporarily unavailable. Please try again shortly." });
  }
};
const decodeList = (value: string) => {
  try { const parsed: unknown = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []; }
  catch { return []; }
};
const testOutput = (row: typeof catalogueTests.$inferSelect) => ({ ...row, keywords: decodeList(row.keywords) });
const packageOutput = (row: typeof healthPackages.$inferSelect) => ({ ...row, testSlugs: decodeList(row.testSlugs) });
const getTestContent = async (db: Awaited<ReturnType<typeof getDb>>, testSlug: string) => {
  try {
    if (!db) return null;
    const [row] = await db.select().from(testContent).where(eq(testContent.testSlug, testSlug)).limit(1);
    if (!row) return null;
    const sources = (() => { try { const parsed: unknown = JSON.parse(row.sources); return Array.isArray(parsed) ? parsed.filter((item): item is { name: string; url: string } => typeof item === "object" && item !== null && typeof (item as { name?: unknown }).name === "string" && typeof (item as { url?: unknown }).url === "string") : []; } catch { return []; } })();
    return { overview: row.overview, orderedFor: decodeList(row.orderedFor), symptoms: decodeList(row.symptoms), sampleType: row.sampleType, fasting: row.fasting, preparation: row.preparation, resultsNote: row.resultsNote, whenToSeeDoctor: decodeList(row.whenToSeeDoctor), managementNote: row.managementNote, relatedSlugs: decodeList(row.relatedSlugs), sources, reviewStatus: row.reviewStatus };
  } catch (error) {
    logger.warn("catalogue.test_content_unavailable", { errorType: error instanceof Error ? error.name : typeof error });
    return null;
  }
};
const labAgeDays = () => { const parsed = Number(process.env.AVIRA_PRICE_MAX_AGE_DAYS ?? 30); return Number.isFinite(parsed) && parsed > 0 && parsed <= 3650 ? parsed : 30; };
const getPublicLabData = async (db: Awaited<ReturnType<typeof getDb>>, testSlug: string) => {
  if (!db) return { prices: [], slots: [], provider: getLabProvider().name };
  try {
    const rows = await db.select({ labId: labTests.labId, labTestId: labTests.id, labName: labs.name, city: labs.city, status: labs.status, priceInr: labTests.priceInr, currency: labTests.currency, source: labTests.source, lastVerifiedAt: labTests.lastVerifiedAt }).from(labTests).innerJoin(labs, eq(labTests.labId, labs.id)).where(and(eq(labTests.testSlug, testSlug), eq(labTests.isActive, true), eq(labs.status, "approved")));
    const prices = rows.map(row => ({ labId: row.labId, labTestId: row.labTestId, labName: row.labName, city: row.city, price: publicPrice({ approved: row.status === "approved", priceInr: row.priceInr, source: row.source, lastVerifiedAt: row.lastVerifiedAt }, labAgeDays()) }));
    const eligibleLabIds = [...new Set(rows.map(row => row.labId))];
    const locationIds = eligibleLabIds.length ? (await db.select({ id: labLocations.id }).from(labLocations).where(and(inArray(labLocations.labId, eligibleLabIds), eq(labLocations.isActive, true)))).map(row => row.id) : [];
    const now = new Date();
    const candidateSlotIds = locationIds.length ? (await db.select({ id: labSlots.id }).from(labSlots).where(and(inArray(labSlots.labLocationId, locationIds), gt(labSlots.startsAt, now))).orderBy(asc(labSlots.startsAt)).limit(20)).map(slot => slot.id) : [];
    if (isFeatureEnabled("BOOKING_ENABLED")) await expireStaleHoldsForSlots(candidateSlotIds);
    const slots = locationIds.length ? await db.select({ id: labSlots.id, labLocationId: labSlots.labLocationId, startsAt: labSlots.startsAt, endsAt: labSlots.endsAt, capacity: labSlots.capacity, reservedCount: labSlots.reservedCount }).from(labSlots).where(and(inArray(labSlots.labLocationId, locationIds), gt(labSlots.startsAt, now))).orderBy(asc(labSlots.startsAt)).limit(20) : [];
    return { prices, slots: slots.filter(slot => slot.reservedCount < slot.capacity), provider: getLabProvider().name };
  } catch (error) { logger.warn("labs.public_unavailable", { errorType: error instanceof Error ? error.name : typeof error }); return { prices: [], slots: [], provider: getLabProvider().name }; }
};
const controlCharacters = /[\u0000-\u001F\u007F]/;
const contactText = (max: number, min = 0) => z.string().trim().min(min).max(max).refine(value => !controlCharacters.test(value), "Control characters are not allowed.");
export const contactEnquiryInput = z.object({
  kind: z.literal("contact"),
  name: contactText(160, 2),
  email: z.email().max(320),
  organisation: contactText(180).optional(),
  city: contactText(100).optional(),
  topic: contactText(100, 2),
  message: contactText(800, 10),
  consent: z.literal(true),
  website: z.string().max(0).optional(),
});
const customerText = (max: number) => z.string().trim().min(1).max(max).refine(value => !controlCharacters.test(value), "Control characters are not allowed.");
const optionalCustomerText = (max: number) => z.string().trim().max(max).refine(value => !controlCharacters.test(value), "Control characters are not allowed.").optional();
const phoneSchema = z.string().trim().regex(/^(?:[6-9]\d{9}|\+91[6-9]\d{9})$/, "Enter a valid Indian phone number.");
const pinSchema = z.string().trim().regex(/^[1-9][0-9]{5}$/, "Enter a valid 6-digit Indian PIN code.");
const profileInput = z.object({ fullName: customerText(180), phone: phoneSchema, preferredCity: optionalCustomerText(100), marketingConsent: z.boolean() });
const addressInput = z.object({ label: customerText(60), line1: customerText(200), line2: optionalCustomerText(200), city: customerText(100), state: customerText(100), postalCode: pinSchema, isDefault: z.boolean().default(false) });
const addressIdInput = z.object({ id: z.number().int().positive() });
const customerUnavailable = (error: unknown, operation: string): never => {
  logger.warn("customer_account.operation_unavailable", { operation, errorType: error instanceof Error ? error.name : typeof error });
  throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Your account details are temporarily unavailable. Please try again shortly." });
};
const customerOperation = async <T>(operation: string, fn: () => Promise<T>): Promise<T> => {
  try { return await fn(); }
  catch (error) { if (error instanceof TRPCError) throw error; return customerUnavailable(error, operation); }
};
const lockCustomerAddressSet = async (tx: any, userId: number) => {
  const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1).for("update");
  if (!owner) throw new TRPCError({ code: "NOT_FOUND", message: "Account not found." });
};

const testInput = z.object({
  slug: slugSchema,
  name: z.string().trim().min(2).max(180),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(10).max(2000),
  keywords: z.array(z.string().trim().min(1).max(50)).max(20),
  isPublished: z.boolean(),
});
const packageInput = z.object({
  slug: slugSchema,
  name: z.string().trim().min(2).max(180),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(10).max(2000),
  testSlugs: z.array(slugSchema).max(30),
  isPublished: z.boolean(),
});
const submissionStatus = z.enum(["new", "reviewing", "closed"]);
const approvedPartnerProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const db = await dbOrThrow();
  const [application] = await db.select().from(partnerApplications).where(eq(partnerApplications.userId, ctx.user.id)).limit(1);
  const approved = requireOwnedApprovedPartner(ctx.user.id, application);
  return next({ ctx: { ...ctx, partnerApplication: approved } });
});
const partnerApplicationInput = z.object({
  organisationName: z.string().trim().min(2).max(180),
  businessEmail: z.email().max(320),
  city: z.string().trim().min(2).max(100),
  servicesOverview: z.string().trim().min(10).max(800),
  consent: z.literal(true),
});
const partnerLocationInput = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(2).max(180),
  address: z.string().trim().min(5).max(500),
  city: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().regex(/^[0-9]{6}$/, "Enter a 6-digit Indian PIN code."),
});
const partnerServiceInput = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(2).max(180),
  description: z.string().trim().min(5).max(800),
  priceInr: z.number().finite().min(0.01).max(99999999.99),
});
const adminPartnerLocationInput = z.object({ id: z.number().int().positive(), name: z.string().trim().min(2).max(180), address: z.string().trim().min(5).max(500), city: z.string().trim().min(2).max(100), postalCode: z.string().trim().regex(/^[0-9]{6}$/), isActive: z.boolean() });
const adminPartnerServiceInput = z.object({ id: z.number().int().positive(), name: z.string().trim().min(2).max(180), description: z.string().trim().min(5).max(800), priceInr: z.number().finite().min(0.01).max(99999999.99), isActive: z.boolean() });
const labInput = z.object({ id: z.number().int().positive().optional(), name: z.string().trim().min(2).max(180), city: z.string().trim().min(2).max(100), accreditationText: z.string().trim().max(500).optional(), accreditationVerifiedAt: z.coerce.date().nullable().optional() });
const labStatusInput = z.object({ id: z.number().int().positive(), status: z.enum(["pending", "approved", "suspended"]) });
const labTestInput = z.object({ id: z.number().int().positive().optional(), labId: z.number().int().positive(), testSlug: slugSchema, priceInr: z.number().finite().nonnegative().nullable(), currency: z.literal("INR"), source: z.string().trim().max(300).nullable(), lastVerifiedAt: z.coerce.date().nullable(), isActive: z.boolean() });

export const aviraRouter = router({
  catalogue: router({
    tests: publicProcedure.input(z.object({ search: z.string().trim().max(120).optional(), category: z.string().trim().max(80).optional(), lifeStage: z.string().trim().max(80).optional() }).optional()).query(async ({ input }) => {
      const db = await dbOrThrow();
      const rows = await db.select().from(catalogueTests).where(and(eq(catalogueTests.isPublished, true), eq(catalogueTests.isDemo, false))).orderBy(asc(catalogueTests.name));
      const needle = input?.search?.toLowerCase();
      const visible = rows.filter(row => (!input?.category || row.category === input.category) && (!input?.lifeStage || row.lifeStage?.split(",").map(value => value.trim()).includes(input.lifeStage)) && (!needle || `${row.name} ${row.category} ${row.description} ${row.keywords}`.toLowerCase().includes(needle)));
      return Promise.all(visible.map(async row => ({ ...testOutput(row), labData: await getPublicLabData(db, row.slug) })));
    }),
    testBySlug: publicProcedure.input(z.object({ slug: slugSchema })).query(async ({ input }) => {
      const db = await dbOrThrow();
      const [row] = await db.select().from(catalogueTests).where(and(eq(catalogueTests.slug, input.slug), eq(catalogueTests.isPublished, true), eq(catalogueTests.isDemo, false))).limit(1);
      return row ? { ...testOutput(row), labData: await getPublicLabData(db, row.slug), content: await getTestContent(db, row.slug) } : null;
    }),
    packages: publicProcedure.input(z.object({ search: z.string().trim().max(120).optional(), category: z.string().trim().max(80).optional(), lifeStage: z.string().trim().max(80).optional() }).optional()).query(async ({ input }) => {
      const db = await dbOrThrow();
      const rows = await db.select().from(healthPackages).where(and(eq(healthPackages.isPublished, true), eq(healthPackages.isDemo, false))).orderBy(asc(healthPackages.name));
      const needle = input?.search?.toLowerCase();
      return rows.filter(row => (!input?.category || row.category === input.category) && (!input?.lifeStage || row.lifeStage?.split(",").map(value => value.trim()).includes(input.lifeStage)) && (!needle || `${row.name} ${row.category} ${row.description}`.toLowerCase().includes(needle))).map(packageOutput);
    }),
    packageBySlug: publicProcedure.input(z.object({ slug: slugSchema })).query(async ({ input }) => {
      const db = await dbOrThrow();
      const [row] = await db.select().from(healthPackages).where(and(eq(healthPackages.slug, input.slug), eq(healthPackages.isPublished, true), eq(healthPackages.isDemo, false))).limit(1);
      if (!row) return null;
      const item = packageOutput(row);
      const included = item.testSlugs.length ? await db.select().from(catalogueTests).where(and(inArray(catalogueTests.slug, item.testSlugs), eq(catalogueTests.isPublished, true), eq(catalogueTests.isDemo, false))) : [];
      return { ...item, tests: included.map(testOutput) };
    }),
  }),

  enquiries: router({
    submit: publicProcedure.input(z.union([contactEnquiryInput, z.object({
      kind: z.literal("partner"),
      name: contactText(160, 2), email: z.email().max(320),
      organisation: contactText(180).optional(), city: contactText(100).optional(),
      topic: contactText(100, 2), message: contactText(800, 10), consent: z.literal(true), website: z.string().max(0).optional(),
    })])).mutation(async ({ input, ctx }) => {
      if (input.website) throw new TRPCError({ code: "BAD_REQUEST", message: "Unable to accept this submission." });
      await enforceSubmissionLimit(`enquiry-ip:${ctx.req.socket.remoteAddress ?? "unknown"}`, "Please wait before sending another enquiry.");
      const db = await dbOrThrow();
      const [created] = await db.insert(enquiries).values({ kind: input.kind, name: input.name, email: input.email, organisation: input.organisation || null, city: input.city || null, topic: input.topic, message: input.message, consentedAt: new Date() }).$returningId();
      return { received: true, reference: created.id, message: "Your enquiry has been saved. No response channel is connected, so this is not a confirmation that AVIRA has replied." };
    }),
  }),

  partners: router({
    application: protectedProcedure.query(async ({ ctx }) => {
      const db = await dbOrThrow();
      const [row] = await db.select({ id: partnerApplications.id, organisationName: partnerApplications.organisationName, businessEmail: partnerApplications.businessEmail, city: partnerApplications.city, servicesOverview: partnerApplications.servicesOverview, status: partnerApplications.status, createdAt: partnerApplications.createdAt, updatedAt: partnerApplications.updatedAt }).from(partnerApplications).where(eq(partnerApplications.userId, ctx.user.id)).limit(1);
      return row ?? null;
    }),
    submitApplication: protectedProcedure.input(partnerApplicationInput.extend({ website: z.string().max(0).optional() })).mutation(async ({ input, ctx }) => {
      if (input.website) throw new TRPCError({ code: "BAD_REQUEST", message: "Unable to accept this submission." });
      await enforceSubmissionLimit(`partner-application:${ctx.user.id}`, "Please wait before resubmitting an application.");
      const db = await dbOrThrow();
      const [existing] = await db.select({ id: partnerApplications.id, status: partnerApplications.status }).from(partnerApplications).where(eq(partnerApplications.userId, ctx.user.id)).limit(1);
      if (existing?.status === "approved" || existing?.status === "suspended") throw new TRPCError({ code: "FORBIDDEN", message: "This partner application cannot be resubmitted." });
      const values = { organisationName: input.organisationName, businessEmail: input.businessEmail, city: input.city, servicesOverview: input.servicesOverview, consentedAt: new Date() };
      if (existing) {
        await db.update(partnerApplications).set({ ...values, status: "pending", reviewedByUserId: null, reviewedAt: null, reviewNote: null }).where(and(eq(partnerApplications.id, existing.id), eq(partnerApplications.userId, ctx.user.id)));
        return { id: existing.id, status: "pending" as const };
      }
      const [created] = await db.insert(partnerApplications).values({ ...values, userId: ctx.user.id }).$returningId();
      return { id: created.id, status: "pending" as const };
    }),
    portal: approvedPartnerProcedure.query(async ({ ctx }) => {
      const db = await dbOrThrow();
      const [locations, services] = await Promise.all([
        db.select().from(partnerLocations).where(eq(partnerLocations.applicationId, ctx.partnerApplication.id)).orderBy(asc(partnerLocations.name)),
        db.select().from(partnerServices).where(eq(partnerServices.applicationId, ctx.partnerApplication.id)).orderBy(asc(partnerServices.name)),
      ]);
      const documentsEnabled = isFeatureEnabled("PARTNER_DOCS_ENABLED");
      const documents = documentsEnabled ? await db.select({ id: partnerDocuments.id, documentType: partnerDocuments.documentType, status: partnerDocuments.status, note: partnerDocuments.note, submittedAt: partnerDocuments.submittedAt, reviewedAt: partnerDocuments.reviewedAt }).from(partnerDocuments).where(eq(partnerDocuments.partnerId, ctx.partnerApplication.id)).orderBy(desc(partnerDocuments.submittedAt)) : [];
      return { application: { id: ctx.partnerApplication.id, organisationName: ctx.partnerApplication.organisationName, businessEmail: ctx.partnerApplication.businessEmail, city: ctx.partnerApplication.city, servicesOverview: ctx.partnerApplication.servicesOverview }, locations, services, documentsEnabled, documents, assignedBookings: [], assignedBookingsAvailable: false };
    }),
    updateProfile: approvedPartnerProcedure.input(partnerApplicationInput.omit({ consent: true })).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      await db.update(partnerApplications).set(input).where(and(eq(partnerApplications.id, ctx.partnerApplication.id), eq(partnerApplications.userId, ctx.user.id)));
      return { saved: true };
    }),
    saveLocation: approvedPartnerProcedure.input(partnerLocationInput).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      const values = { name: input.name, address: input.address, city: input.city, postalCode: input.postalCode, isActive: true };
      if (input.id) {
        const [existing] = await db.select({ id: partnerLocations.id }).from(partnerLocations).where(and(eq(partnerLocations.id, input.id), eq(partnerLocations.applicationId, ctx.partnerApplication.id))).limit(1);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Location not found in this partner account." });
        await db.update(partnerLocations).set(values).where(and(eq(partnerLocations.id, input.id), eq(partnerLocations.applicationId, ctx.partnerApplication.id)));
        return { saved: true, id: input.id };
      }
      const [created] = await db.insert(partnerLocations).values({ ...values, applicationId: ctx.partnerApplication.id }).$returningId();
      return { saved: true, id: created.id };
    }),
    archiveLocation: approvedPartnerProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      const [existing] = await db.select({ id: partnerLocations.id }).from(partnerLocations).where(and(eq(partnerLocations.id, input.id), eq(partnerLocations.applicationId, ctx.partnerApplication.id))).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Location not found in this partner account." });
      await db.update(partnerLocations).set({ isActive: false }).where(and(eq(partnerLocations.id, input.id), eq(partnerLocations.applicationId, ctx.partnerApplication.id)));
      return { archived: true };
    }),
    saveService: approvedPartnerProcedure.input(partnerServiceInput).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      const values = { name: input.name, description: input.description, priceInr: input.priceInr.toFixed(2), isActive: true };
      if (input.id) {
        const [existing] = await db.select({ id: partnerServices.id }).from(partnerServices).where(and(eq(partnerServices.id, input.id), eq(partnerServices.applicationId, ctx.partnerApplication.id))).limit(1);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found in this partner account." });
        await db.update(partnerServices).set(values).where(and(eq(partnerServices.id, input.id), eq(partnerServices.applicationId, ctx.partnerApplication.id)));
        return { saved: true, id: input.id };
      }
      const [created] = await db.insert(partnerServices).values({ ...values, applicationId: ctx.partnerApplication.id }).$returningId();
      return { saved: true, id: created.id };
    }),
    archiveService: approvedPartnerProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      const [existing] = await db.select({ id: partnerServices.id }).from(partnerServices).where(and(eq(partnerServices.id, input.id), eq(partnerServices.applicationId, ctx.partnerApplication.id))).limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Service not found in this partner account." });
      await db.update(partnerServices).set({ isActive: false }).where(and(eq(partnerServices.id, input.id), eq(partnerServices.applicationId, ctx.partnerApplication.id)));
      return { archived: true };
    }),
  }),

  account: router({
    getProfile: protectedProcedure.query(async ({ ctx }) => customerOperation("profile.read", async () => {
      const db = await dbOrThrow();
      const [profile] = await db.select({ id: customerProfiles.id, userId: customerProfiles.userId, fullName: customerProfiles.fullName, phone: customerProfiles.phone, preferredCity: customerProfiles.preferredCity, marketingConsent: customerProfiles.marketingConsent, marketingConsentedAt: customerProfiles.marketingConsentedAt }).from(customerProfiles).where(eq(customerProfiles.userId, ctx.user.id)).limit(1);
      return profile ?? null;
    })),
    upsertProfile: protectedProcedure.input(profileInput).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`customer-profile:${ctx.user.id}`, "Please wait before saving your profile again.");
      return customerOperation("profile.write", async () => {
        const db = await dbOrThrow();
        const now = input.marketingConsent ? new Date() : null;
        await db.transaction(async tx => {
          const [prior] = await tx.select({ marketingConsent: customerProfiles.marketingConsent }).from(customerProfiles).where(eq(customerProfiles.userId, ctx.user.id)).limit(1).for("update");
          await tx.insert(customerProfiles).values({ userId: ctx.user.id, fullName: input.fullName, phone: input.phone, preferredCity: input.preferredCity || null, marketingConsent: input.marketingConsent, marketingConsentedAt: now }).onDuplicateKeyUpdate({ set: { fullName: input.fullName, phone: input.phone, preferredCity: input.preferredCity || null, marketingConsent: input.marketingConsent, marketingConsentedAt: now } });
          if ((prior?.marketingConsent ?? false) !== input.marketingConsent) await tx.insert(consentRecords).values({ userId: ctx.user.id, category: "email_marketing", noticeVersion: "v1.0", status: input.marketingConsent ? "granted" : "withdrawn", occurredAt: new Date() });
          const [profile] = await tx.select({ id: customerProfiles.id }).from(customerProfiles).where(eq(customerProfiles.userId, ctx.user.id)).limit(1);
          if (profile) await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: "upsert", entityType: "customer_profile", entityId: profile.id });
        });
        return { saved: true as const };
      });
    }),
    listAddresses: protectedProcedure.query(async ({ ctx }) => customerOperation("address.list", async () => {
      const db = await dbOrThrow();
      return db.select({ id: customerAddresses.id, label: customerAddresses.label, line1: customerAddresses.line1, line2: customerAddresses.line2, city: customerAddresses.city, state: customerAddresses.state, postalCode: customerAddresses.postalCode, isDefault: customerAddresses.isDefault, createdAt: customerAddresses.createdAt, updatedAt: customerAddresses.updatedAt }).from(customerAddresses).where(and(eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt))).orderBy(desc(customerAddresses.isDefault), asc(customerAddresses.label));
    })),
    createAddress: protectedProcedure.input(addressInput).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`customer-address-create:${ctx.user.id}`, "Please wait before adding another address.");
      return customerOperation("address.create", async () => {
        const db = await dbOrThrow();
        return db.transaction(async tx => {
          await lockCustomerAddressSet(tx, ctx.user.id);
          const active = await tx.select({ id: customerAddresses.id, isDefault: customerAddresses.isDefault }).from(customerAddresses).where(and(eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt)));
          if (active.length >= 10) throw new TRPCError({ code: "BAD_REQUEST", message: "You can save up to 10 addresses." });
          const makeDefault = input.isDefault || active.length === 0;
          if (makeDefault) await tx.update(customerAddresses).set({ isDefault: false }).where(and(eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt)));
          const [created] = await tx.insert(customerAddresses).values({ userId: ctx.user.id, label: input.label, line1: input.line1, line2: input.line2 || null, city: input.city, state: input.state, postalCode: input.postalCode, isDefault: makeDefault }).$returningId();
          await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: "create", entityType: "customer_address", entityId: created.id });
          return { id: created.id, saved: true as const };
        });
      });
    }),
    updateAddress: protectedProcedure.input(addressIdInput.extend(addressInput.shape)).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`customer-address-update:${ctx.user.id}`, "Please wait before updating an address again.");
      return customerOperation("address.update", async () => {
        const db = await dbOrThrow();
        return db.transaction(async tx => {
          await lockCustomerAddressSet(tx, ctx.user.id);
          const [existing] = await tx.select({ id: customerAddresses.id, isDefault: customerAddresses.isDefault }).from(customerAddresses).where(and(eq(customerAddresses.id, input.id), eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt))).limit(1);
          if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Address not found." });
          const makeDefault = input.isDefault || existing.isDefault;
          if (makeDefault) await tx.update(customerAddresses).set({ isDefault: false }).where(and(eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt)));
          await tx.update(customerAddresses).set({ label: input.label, line1: input.line1, line2: input.line2 || null, city: input.city, state: input.state, postalCode: input.postalCode, isDefault: makeDefault }).where(and(eq(customerAddresses.id, input.id), eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt)));
          await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: "update", entityType: "customer_address", entityId: input.id });
          return { saved: true as const };
        });
      });
    }),
    deleteAddress: protectedProcedure.input(addressIdInput).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`customer-address-delete:${ctx.user.id}`, "Please wait before deleting an address again.");
      return customerOperation("address.delete", async () => {
        const db = await dbOrThrow();
        return db.transaction(async tx => {
          await lockCustomerAddressSet(tx, ctx.user.id);
          const [existing] = await tx.select({ id: customerAddresses.id, isDefault: customerAddresses.isDefault }).from(customerAddresses).where(and(eq(customerAddresses.id, input.id), eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt))).limit(1);
          if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Address not found." });
          await tx.update(customerAddresses).set({ deletedAt: new Date(), isDefault: false }).where(and(eq(customerAddresses.id, input.id), eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt)));
          if (existing.isDefault) {
            const [replacement] = await tx.select({ id: customerAddresses.id }).from(customerAddresses).where(and(eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt))).orderBy(asc(customerAddresses.createdAt)).limit(1);
            if (replacement) await tx.update(customerAddresses).set({ isDefault: true }).where(and(eq(customerAddresses.id, replacement.id), eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt)));
          }
          await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: "delete", entityType: "customer_address", entityId: input.id });
          return { deleted: true as const };
        });
      });
    }),
    setDefaultAddress: protectedProcedure.input(addressIdInput).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`customer-address-default:${ctx.user.id}`, "Please wait before changing the default address again.");
      return customerOperation("address.default", async () => {
        const db = await dbOrThrow();
        return db.transaction(async tx => {
          await lockCustomerAddressSet(tx, ctx.user.id);
          const [existing] = await tx.select({ id: customerAddresses.id }).from(customerAddresses).where(and(eq(customerAddresses.id, input.id), eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt))).limit(1);
          if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Address not found." });
          await tx.update(customerAddresses).set({ isDefault: false }).where(and(eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt)));
          await tx.update(customerAddresses).set({ isDefault: true }).where(and(eq(customerAddresses.id, input.id), eq(customerAddresses.userId, ctx.user.id), isNull(customerAddresses.deletedAt)));
          await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: "default", entityType: "customer_address", entityId: input.id });
          return { saved: true as const };
        });
      });
    }),
    listMyRequests: protectedProcedure.query(async ({ ctx }) => {
      const db = await dbOrThrow();
      return db.select({ id: bookingRequests.id, itemType: bookingRequests.itemType, itemSlug: bookingRequests.itemSlug, itemName: bookingRequests.itemName, city: bookingRequests.city, status: bookingRequests.status, createdAt: bookingRequests.createdAt }).from(bookingRequests).where(eq(bookingRequests.userId, ctx.user.id)).orderBy(desc(bookingRequests.createdAt));
    }),
  }),

  requests: router({
    create: protectedProcedure.input(z.object({
      itemType: z.enum(["test", "package"]),
      itemSlug: slugSchema,
      city: z.string().trim().max(100).optional(),
      consent: z.literal(true),
    })).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`follow-up-user:${ctx.user.id}`, "Please wait before submitting another follow-up request.");
      const db = await dbOrThrow();
      const table = input.itemType === "test" ? catalogueTests : healthPackages;
      const [item] = await db.select().from(table).where(and(eq(table.slug, input.itemSlug), eq(table.isPublished, true), eq(table.isDemo, false))).limit(1);
      if (!item) throw new TRPCError({ code: "NOT_FOUND", message: "That catalogue entry is no longer available." });
      const [created] = await db.insert(bookingRequests).values({ userId: ctx.user.id, itemType: input.itemType, itemSlug: item.slug, itemName: item.name, city: input.city || null, consentedAt: new Date() }).$returningId();
      return { id: created.id, status: "new" as const, confirmed: false };
    }),
    mine: protectedProcedure.query(async ({ ctx }) => {
      const db = await dbOrThrow();
      return db.select({ id: bookingRequests.id, itemType: bookingRequests.itemType, itemSlug: bookingRequests.itemSlug, itemName: bookingRequests.itemName, city: bookingRequests.city, status: bookingRequests.status, createdAt: bookingRequests.createdAt }).from(bookingRequests).where(eq(bookingRequests.userId, ctx.user.id)).orderBy(desc(bookingRequests.createdAt));
    }),
  }),
  notifications: router({
    preferences: protectedProcedure.query(async ({ ctx }) => getMyEmailPreferences(ctx.user.id)),
    updatePreferences: protectedProcedure.input(z.object({ serviceEnabled: z.boolean(), marketingEnabled: z.boolean(), noticeVersion: z.string().trim().min(2).max(40) })).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`notification-preferences:${ctx.user.id}`, "Please wait before changing communication preferences.");
      return updateEmailPreferences(ctx.user.id, input);
    }),
  }),
  privacy: router({
    requests: protectedProcedure.query(async ({ ctx }) => listMyPrivacyRequests(ctx.user.id)),
    recordConsent: protectedProcedure.input(z.object({ category: z.enum(["privacy_notice", "data_processing"]), noticeVersion: z.string().trim().min(2).max(40) })).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`privacy-consent:${ctx.user.id}`, "Please wait before updating privacy preferences.");
      return recordConsent(ctx.user.id, input);
    }),
    withdrawAllOptionalConsent: protectedProcedure.input(z.object({ noticeVersion: z.string().trim().min(2).max(40) })).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`privacy-withdraw:${ctx.user.id}`, "Please wait before changing privacy preferences.");
      return withdrawConsents(ctx.user.id, input.noticeVersion);
    }),
    exportMyData: protectedProcedure.mutation(async ({ ctx }) => {
      await enforceSubmissionLimit(`privacy-export:${ctx.user.id}`, "Please wait before requesting another export.");
      const result = await exportMyData(ctx.user.id);
      await createPrivacyRequest(ctx.user.id, "export");
      return result;
    }),
    requestDeletion: protectedProcedure.mutation(async ({ ctx }) => {
      await enforceSubmissionLimit(`privacy-delete:${ctx.user.id}`, "Please wait before submitting another deletion request.");
      return createPrivacyRequest(ctx.user.id, "deletion");
    }),
  }),
  payments: router({
    mine: protectedProcedure.query(async ({ ctx }) => listMyPayments(ctx.user.id)),
    createOrder: protectedProcedure.input(z.object({ bookingId: z.number().int().positive(), idempotencyKey: z.string().trim().min(12).max(120) })).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`payment:${ctx.user.id}`, "Please wait before retrying payment.");
      return createPaymentOrder(ctx.user.id, input.bookingId, input.idempotencyKey);
    }),
    verify: protectedProcedure.input(z.object({ paymentId: z.number().int().positive(), providerPaymentId: z.string().trim().min(1).max(180), signature: z.string().trim().min(1).max(256) })).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`payment-verify:${ctx.user.id}`, "Please wait before retrying verification.");
      return verifyPayment(ctx.user.id, input.paymentId, input.providerPaymentId, input.signature);
    }),
    simulateMock: protectedProcedure.input(z.object({ paymentId: z.number().int().positive() })).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`payment-test:${ctx.user.id}`, "Please wait before trying another test capture.");
      return simulateMockPayment(ctx.user.id, input.paymentId);
    }),
  }),
  bookings: router({
    mine: protectedProcedure.query(async ({ ctx }) => listMyBookings(ctx.user.id)),
    create: protectedProcedure.input(z.object({ labId: z.number().int().positive(), labLocationId: z.number().int().positive(), labTestId: z.number().int().positive(), testSlug: slugSchema, slotId: z.number().int().positive(), addressId: z.number().int().positive().nullable().optional(), idempotencyKey: z.string().trim().min(12).max(120) })).mutation(async ({ input, ctx }) => {
      await enforceSubmissionLimit(`booking:${ctx.user.id}`, "Please wait before starting another booking.");
      return createBooking({ ...input, userId: ctx.user.id });
    }),
    cancel: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input, ctx }) => cancelBooking(ctx.user.id, input.id)),
  }),

  admin: router({
    payments: adminProcedure.input(z.object({ status: z.enum(["created", "authorized", "captured", "failed", "refunded", "partially_refunded", "needs_review"]).optional(), limit: z.number().int().min(1).max(200).optional() }).optional()).query(async ({ input }) => listAdminPayments(input ?? {})),
    refundPayment: adminProcedure.input(z.object({ paymentId: z.number().int().positive(), amountMinor: z.number().int().positive(), reasonCode: z.string().trim().min(2).max(80), idempotencyKey: z.string().trim().min(12).max(120) })).mutation(async ({ input, ctx }) => requestRefund({ ...input, actorUserId: ctx.user.id, requestedByType: "admin" })),
    bookings: adminProcedure.query(async () => {
      const db = await dbOrThrow();
      return db.select().from((await import("../drizzle/schema")).bookings).orderBy(desc((await import("../drizzle/schema")).bookings.createdAt)).limit(500);
    }),
    cancelBooking: adminProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input, ctx }) => cancelBooking(ctx.user.id, input.id, "admin")),
    expireBooking: adminProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input, ctx }) => ({ expired: await expireBooking(input.id, ctx.user.id) })),
    partnerRecords: adminProcedure.query(async () => {
      const db = await dbOrThrow();
      const [applications, locations, services] = await Promise.all([
        db.select({ id: partnerApplications.id, userId: users.id, name: users.name, email: users.email, organisationName: partnerApplications.organisationName, businessEmail: partnerApplications.businessEmail, city: partnerApplications.city, servicesOverview: partnerApplications.servicesOverview, status: partnerApplications.status, createdAt: partnerApplications.createdAt, reviewedAt: partnerApplications.reviewedAt, reviewNote: partnerApplications.reviewNote }).from(partnerApplications).innerJoin(users, eq(partnerApplications.userId, users.id)).orderBy(desc(partnerApplications.createdAt)).limit(200),
        db.select({ id: partnerLocations.id, applicationId: partnerLocations.applicationId, name: partnerLocations.name, city: partnerLocations.city, address: partnerLocations.address, postalCode: partnerLocations.postalCode, isActive: partnerLocations.isActive }).from(partnerLocations).orderBy(asc(partnerLocations.city)).limit(500),
        db.select({ id: partnerServices.id, applicationId: partnerServices.applicationId, name: partnerServices.name, description: partnerServices.description, priceInr: partnerServices.priceInr, isActive: partnerServices.isActive }).from(partnerServices).orderBy(asc(partnerServices.name)).limit(500),
      ]);
      return { applications, locations, services };
    }),
    updatePartnerApplicationStatus: adminProcedure.input(z.object({ id: z.number().int().positive(), status: z.enum(["reviewing", "approved", "rejected", "suspended"]), externalReviewCompleted: z.boolean().default(false), reviewNote: z.string().trim().max(1000).optional() })).mutation(async ({ input, ctx }) => {
      if (input.status === "approved" && !input.externalReviewCompleted) throw new TRPCError({ code: "BAD_REQUEST", message: "Confirm that laboratory identity and submitted evidence were reviewed through the approved secure channel before approval." });
      const db = await dbOrThrow();
      await db.transaction(async tx => {
        const [existing] = await tx.select({ id: partnerApplications.id, userId: partnerApplications.userId, status: partnerApplications.status }).from(partnerApplications).where(eq(partnerApplications.id, input.id)).limit(1);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Partner application not found." });
        if (input.status === "approved" && existing.userId === ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "An administrator cannot approve their own partner application." });
        await tx.update(partnerApplications).set({ status: input.status, reviewedByUserId: ctx.user.id, reviewedAt: new Date(), reviewNote: input.reviewNote || null }).where(eq(partnerApplications.id, input.id));
        if (existing.status !== input.status && (input.status === "approved" || input.status === "rejected")) {
          await enqueueNotification(tx, { type: input.status === "approved" ? "partner_approved" : "partner_rejected", recipientRef: `user:${existing.userId}`, payload: { applicationId: input.id, status: input.status }, idempotencyKey: `partner-status:${input.id}:${existing.status}:${input.status}:${existing.status ? Date.now() : 0}` });
        }
        await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: `partner:${input.status}`, entityType: "partner_application", entityId: input.id });
      });
      return { updated: true };
    }),
    partnerDocumentQueue: adminProcedure.query(async () => {
      if (!isFeatureEnabled("PARTNER_DOCS_ENABLED")) return { enabled: false, documents: [] };
      const db = await dbOrThrow();
      const documents = await db.select({ id: partnerDocuments.id, partnerId: partnerDocuments.partnerId, documentType: partnerDocuments.documentType, mime: partnerDocuments.mime, size: partnerDocuments.size, checksum: partnerDocuments.checksum, status: partnerDocuments.status, note: partnerDocuments.note, submittedAt: partnerDocuments.submittedAt, reviewedAt: partnerDocuments.reviewedAt, organisationName: partnerApplications.organisationName }).from(partnerDocuments).innerJoin(partnerApplications, eq(partnerDocuments.partnerId, partnerApplications.id)).orderBy(asc(partnerDocuments.status), desc(partnerDocuments.submittedAt)).limit(200);
      const reviewRows = documents.length ? await db.select({ id: partnerDocumentReviews.id, documentId: partnerDocumentReviews.documentId, decision: partnerDocumentReviews.decision, note: partnerDocumentReviews.note, createdAt: partnerDocumentReviews.createdAt, reviewerName: users.name }).from(partnerDocumentReviews).innerJoin(users, eq(partnerDocumentReviews.reviewerUserId, users.id)).where(inArray(partnerDocumentReviews.documentId, documents.map(doc => doc.id))).orderBy(desc(partnerDocumentReviews.createdAt)) : [];
      return { enabled: true, documents: documents.map(doc => ({ ...doc, reviews: reviewRows.filter(review => review.documentId === doc.id) })) };
    }),
    reviewPartnerDocument: adminProcedure.input(z.object({ id: z.number().int().positive(), decision: z.enum(["accepted", "rejected"]), note: z.string().trim().max(1000).optional() })).mutation(async ({ input, ctx }) => {
      if (!isFeatureEnabled("PARTNER_DOCS_ENABLED")) throw new TRPCError({ code: "NOT_FOUND", message: "Document review is not enabled." });
      if (input.decision === "rejected" && !input.note) throw new TRPCError({ code: "BAD_REQUEST", message: "Add a short review note when rejecting a document." });
      await enforceSubmissionLimit(`partner-document-review:${ctx.user.id}`, "Please wait before reviewing another document.");
      const db = await dbOrThrow();
      await db.transaction(async tx => {
        const [doc] = await tx.select({ id: partnerDocuments.id, status: partnerDocuments.status }).from(partnerDocuments).where(eq(partnerDocuments.id, input.id)).limit(1).for("update");
        if (!doc) throw new TRPCError({ code: "NOT_FOUND", message: "Document not found." });
        if (doc.status !== "submitted") throw new TRPCError({ code: "CONFLICT", message: "Only submitted documents can be reviewed." });
        const now = new Date();
        await tx.update(partnerDocuments).set({ status: input.decision, reviewer: ctx.user.id, note: input.note || null, reviewedAt: now }).where(and(eq(partnerDocuments.id, input.id), eq(partnerDocuments.status, "submitted")));
        await tx.insert(partnerDocumentReviews).values({ documentId: input.id, reviewerUserId: ctx.user.id, decision: input.decision, note: input.note || null });
        await tx.insert(privateDocumentAccess).values({ actorUserId: ctx.user.id, documentType: "partner_document", documentId: input.id, action: "review", result: "allowed" });
        await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: `partner_document:${input.decision}`, entityType: "partner_document", entityId: input.id });
      });
      return { reviewed: true };
    }),
    partnerDocumentHistory: adminProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => {
      if (!isFeatureEnabled("PARTNER_DOCS_ENABLED")) return [];
      const db = await dbOrThrow();
      return db.select({ id: partnerDocumentReviews.id, decision: partnerDocumentReviews.decision, note: partnerDocumentReviews.note, createdAt: partnerDocumentReviews.createdAt, reviewerName: users.name }).from(partnerDocumentReviews).innerJoin(users, eq(partnerDocumentReviews.reviewerUserId, users.id)).where(eq(partnerDocumentReviews.documentId, input.id)).orderBy(desc(partnerDocumentReviews.createdAt));
    }),
    updatePartnerLocation: adminProcedure.input(adminPartnerLocationInput).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      await db.transaction(async tx => {
        const [existing] = await tx.select({ id: partnerLocations.id }).from(partnerLocations).where(eq(partnerLocations.id, input.id)).limit(1);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Partner location not found." });
        await tx.update(partnerLocations).set({ name: input.name, address: input.address, city: input.city, postalCode: input.postalCode, isActive: input.isActive }).where(eq(partnerLocations.id, input.id));
        await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: input.isActive ? "update" : "archive", entityType: "partner_location", entityId: input.id });
      });
      return { updated: true };
    }),
    updatePartnerService: adminProcedure.input(adminPartnerServiceInput).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      await db.transaction(async tx => {
        const [existing] = await tx.select({ id: partnerServices.id }).from(partnerServices).where(eq(partnerServices.id, input.id)).limit(1);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Partner service not found." });
        await tx.update(partnerServices).set({ name: input.name, description: input.description, priceInr: input.priceInr.toFixed(2), isActive: input.isActive }).where(eq(partnerServices.id, input.id));
        await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: input.isActive ? "update" : "archive", entityType: "partner_service", entityId: input.id });
      });
      return { updated: true };
    }),
    catalogue: adminProcedure.query(async () => {
      const db = await dbOrThrow();
      const [tests, packages] = await Promise.all([db.select().from(catalogueTests).orderBy(asc(catalogueTests.name)), db.select().from(healthPackages).orderBy(asc(healthPackages.name))]);
      return { tests: tests.map(testOutput), packages: packages.map(packageOutput) };
    }),
    saveTest: adminProcedure.input(testInput).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      await db.transaction(async tx => {
        await tx.insert(catalogueTests).values({ ...input, keywords: JSON.stringify(input.keywords), isDemo: true }).onDuplicateKeyUpdate({ set: { name: input.name, category: input.category, description: input.description, keywords: JSON.stringify(input.keywords), isPublished: input.isPublished, isDemo: true } });
        const [row] = await tx.select({ id: catalogueTests.id }).from(catalogueTests).where(eq(catalogueTests.slug, input.slug)).limit(1);
        if (row) await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: "save", entityType: "catalogue_test", entityId: row.id });
      });
      return { saved: true, isDemo: true as const };
    }),
    savePackage: adminProcedure.input(packageInput).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      const existing = input.testSlugs.length ? await db.select({ slug: catalogueTests.slug }).from(catalogueTests).where(inArray(catalogueTests.slug, input.testSlugs)) : [];
      const existingSlugs = new Set(existing.map(row => row.slug));
      if (input.testSlugs.some(slug => !existingSlugs.has(slug))) throw new TRPCError({ code: "BAD_REQUEST", message: "Remove test slugs that do not exist in the catalogue." });
      await db.transaction(async tx => {
        await tx.insert(healthPackages).values({ ...input, testSlugs: JSON.stringify(input.testSlugs), isDemo: true }).onDuplicateKeyUpdate({ set: { name: input.name, category: input.category, description: input.description, testSlugs: JSON.stringify(input.testSlugs), isPublished: input.isPublished, isDemo: true } });
        const [row] = await tx.select({ id: healthPackages.id }).from(healthPackages).where(eq(healthPackages.slug, input.slug)).limit(1);
        if (row) await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: "save", entityType: "health_package", entityId: row.id });
      });
      return { saved: true, isDemo: true as const };
    }),
    labs: adminProcedure.query(async () => {
      const db = await dbOrThrow();
      const [labRows, locationRows, testRows] = await Promise.all([db.select().from(labs).orderBy(asc(labs.name)).limit(500), db.select().from(labLocations).orderBy(asc(labLocations.city)).limit(1000), db.select().from(labTests).orderBy(asc(labTests.testSlug)).limit(2000)]);
      return { labs: labRows, locations: locationRows, tests: testRows.map(row => ({ ...row, freshness: publicPrice({ approved: true, priceInr: row.priceInr, source: row.source, lastVerifiedAt: row.lastVerifiedAt }).freshness })) };
    }),
    saveLab: adminProcedure.input(labInput).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      return db.transaction(async tx => { let id = input.id; if (id) await tx.update(labs).set({ name: input.name, city: input.city, accreditationText: input.accreditationText || null, accreditationVerifiedAt: input.accreditationVerifiedAt ?? null }).where(eq(labs.id, id)); else { const [created] = await tx.insert(labs).values({ name: input.name, city: input.city, accreditationText: input.accreditationText || null, accreditationVerifiedAt: input.accreditationVerifiedAt ?? null }).$returningId(); id = created.id; } await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: "save", entityType: "lab", entityId: id }); return { saved: true, id }; });
    }),
    updateLabStatus: adminProcedure.input(labStatusInput).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      await db.transaction(async tx => { const [existing] = await tx.select({ id: labs.id }).from(labs).where(eq(labs.id, input.id)).limit(1); if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Lab not found." }); await tx.update(labs).set({ status: input.status }).where(eq(labs.id, input.id)); await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: `status:${input.status}`, entityType: "lab", entityId: input.id }); });
      return { updated: true };
    }),
    saveLabTest: adminProcedure.input(labTestInput).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      return db.transaction(async tx => { let id = input.id; const values = { labId: input.labId, testSlug: input.testSlug, priceInr: input.priceInr === null ? null : input.priceInr.toFixed(2), currency: input.currency, source: input.source || null, lastVerifiedAt: input.lastVerifiedAt, isActive: input.isActive }; if (id) await tx.update(labTests).set(values).where(eq(labTests.id, id)); else { const [created] = await tx.insert(labTests).values(values).$returningId(); id = created.id; } await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: "save", entityType: "lab_test", entityId: id }); return { saved: true, id }; });
    }),
    enquiries: adminProcedure.query(async () => {
      const db = await dbOrThrow();
      return db.select().from(enquiries).orderBy(desc(enquiries.createdAt)).limit(200);
    }),
    bookingRequests: adminProcedure.query(async () => {
      const db = await dbOrThrow();
      return db.select({ id: bookingRequests.id, userId: users.id, name: users.name, email: users.email, itemType: bookingRequests.itemType, itemSlug: bookingRequests.itemSlug, itemName: bookingRequests.itemName, city: bookingRequests.city, status: bookingRequests.status, createdAt: bookingRequests.createdAt }).from(bookingRequests).innerJoin(users, eq(bookingRequests.userId, users.id)).orderBy(desc(bookingRequests.createdAt)).limit(200);
    }),
    updateEnquiryStatus: adminProcedure.input(z.object({ id: z.number().int().positive(), status: submissionStatus })).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      await db.transaction(async tx => {
        const [existing] = await tx.select({ id: enquiries.id }).from(enquiries).where(eq(enquiries.id, input.id)).limit(1);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Enquiry not found." });
        await tx.update(enquiries).set({ status: input.status }).where(eq(enquiries.id, input.id));
        await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: `status:${input.status}`, entityType: "enquiry", entityId: input.id });
      });
      return { updated: true };
    }),
    updateBookingRequestStatus: adminProcedure.input(z.object({ id: z.number().int().positive(), status: submissionStatus })).mutation(async ({ input, ctx }) => {
      const db = await dbOrThrow();
      await db.transaction(async tx => {
        const [existing] = await tx.select({ id: bookingRequests.id }).from(bookingRequests).where(eq(bookingRequests.id, input.id)).limit(1);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Follow-up request not found." });
        await tx.update(bookingRequests).set({ status: input.status }).where(eq(bookingRequests.id, input.id));
        await writeAdminAudit(tx, { actorUserId: ctx.user.id, action: `status:${input.status}`, entityType: "booking_request", entityId: input.id });
      });
      return { updated: true };
    }),
    audit: adminProcedure.query(async () => {
      const db = await dbOrThrow();
      return db.select().from(adminAuditLog).orderBy(desc(adminAuditLog.createdAt)).limit(100);
    }),
  }),
});
