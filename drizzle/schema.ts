import { boolean, customType, decimal, foreignKey, index, int, mysqlEnum, mysqlTable, primaryKey, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

/** Core application users. Never expose role assignment in a customer profile. */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  /** Canonicalized email used for password authentication. */
  emailCanonical: varchar("emailCanonical", { length: 320 }),
  /** Scrypt password hash only; plaintext passwords are never stored. */
  passwordHash: varchar("passwordHash", { length: 255 }),
  emailVerifiedAt: timestamp("emailVerifiedAt"),
  passwordUpdatedAt: timestamp("passwordUpdatedAt"),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
  /** Incrementing this revokes every previously issued app session for the user. */
  sessionVersion: int("sessionVersion").notNull().default(1),
}, table => [uniqueIndex("users_email_canonical_uq").on(table.emailCanonical)]);

/** Single-use password-auth tokens. Only SHA-256 token hashes are stored. */
export const authTokens = mysqlTable("avira_auth_tokens", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  type: mysqlEnum("type", ["email_verification", "password_reset"]).notNull(),
  tokenHash: varchar("tokenHash", { length: 64 }).notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [uniqueIndex("avira_auth_tokens_hash_uq").on(table.tokenHash), index("avira_auth_tokens_user_type_idx").on(table.userId, table.type, table.expiresAt), foreignKey({ name: "avira_auth_tokens_user_fk", columns: [table.userId], foreignColumns: [users.id] }).onDelete("cascade")]);

/** Short-lived, single-use email login codes; only a keyed digest is stored. */
export const emailLoginCodes = mysqlTable("avira_email_login_codes", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  codeHash: varchar("codeHash", { length: 64 }).notNull(),
  attempts: int("attempts").notNull().default(0),
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [uniqueIndex("avira_email_login_codes_hash_uq").on(table.codeHash), index("avira_email_login_codes_user_idx").on(table.userId, table.createdAt), index("avira_email_login_codes_exp_idx").on(table.expiresAt), foreignKey({ name: "avira_email_login_codes_user_fk", columns: [table.userId], foreignColumns: [users.id] }).onDelete("cascade")]);

/** Minimal callback/waitlist lead. Admin email delivery never includes its email. */
export const waitlistLeads = mysqlTable("avira_waitlist_leads", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  emailCanonical: varchar("emailCanonical", { length: 320 }).notNull(),
  postalCode: varchar("postalCode", { length: 6 }).notNull(),
  interest: mysqlEnum("interest", ["service_updates", "callback", "location_updates"]).notNull(),
  consentVersion: varchar("consentVersion", { length: 64 }).notNull(),
  consentedAt: timestamp("consentedAt").notNull(),
  withdrawTokenHash: varchar("withdrawTokenHash", { length: 64 }).notNull(),
  userEmailStatus: mysqlEnum("userEmailStatus", ["pending", "sent", "failed"]).notNull().default("pending"),
  adminEmailStatus: mysqlEnum("adminEmailStatus", ["pending", "sent", "failed"]).notNull().default("pending"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_waitlist_email_uq").on(table.emailCanonical), uniqueIndex("avira_waitlist_withdraw_uq").on(table.withdrawTokenHash), index("avira_waitlist_created_idx").on(table.createdAt), index("avira_waitlist_email_status_idx").on(table.userEmailStatus, table.adminEmailStatus)]);

/** Consent audit is linked to a lead and deleted with it after an explicit withdrawal. */
export const waitlistConsentRecords = mysqlTable("avira_waitlist_consent_records", {
  id: int("id").autoincrement().primaryKey(),
  leadId: int("leadId").notNull(),
  consentVersion: varchar("consentVersion", { length: 64 }).notNull(),
  consentText: varchar("consentText", { length: 1200 }).notNull(),
  status: mysqlEnum("status", ["granted", "withdrawn"]).notNull(),
  occurredAt: timestamp("occurredAt").notNull(),
}, table => [index("avira_waitlist_consent_lead_idx").on(table.leadId, table.occurredAt), foreignKey({ name: "avira_waitlist_consent_lead_fk", columns: [table.leadId], foreignColumns: [waitlistLeads.id] }).onDelete("cascade")]);

/** TOTP key material is AES-GCM encrypted; the encryption key remains in Render. */
export const adminTotpFactors = mysqlTable("avira_admin_totp_factors", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  secretCiphertext: varchar("secretCiphertext", { length: 512 }).notNull(),
  enabledAt: timestamp("enabledAt"),
  pendingExpiresAt: timestamp("pendingExpiresAt"),
  lastCounter: int("lastCounter").notNull().default(-1),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_admin_totp_user_uq").on(table.userId), foreignKey({ name: "avira_admin_totp_user_fk", columns: [table.userId], foreignColumns: [users.id] }).onDelete("cascade")]);

/** Shared, atomic submission throttles; keys are keyed hashes, not raw identities. */
export const rateLimitBuckets = mysqlTable("avira_rate_limit_buckets", {
  bucketKey: varchar("bucketKey", { length: 64 }).notNull(),
  attemptCount: int("attemptCount").notNull().default(0),
  windowStartedAt: timestamp("windowStartedAt").notNull(),
}, table => [primaryKey({ columns: [table.bucketKey], name: "avira_rate_limit_buckets_pk" }), index("avira_rate_limit_window_idx").on(table.windowStartedAt)]);

/** Publicly visible rows are still marked demo until reviewed provider data exists. */
export const catalogueTests = mysqlTable("avira_catalogue_tests", {
  id: int("id").autoincrement().primaryKey(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  name: varchar("name", { length: 180 }).notNull(),
  category: varchar("category", { length: 80 }).notNull(),
  description: text("description").notNull(),
  keywords: text("keywords").notNull(),
  lifeStage: varchar("lifeStage", { length: 255 }),
  isPublished: boolean("isPublished").notNull().default(true),
  isDemo: boolean("isDemo").notNull().default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("avira_tests_published_idx").on(table.isPublished)]);

export const healthPackages = mysqlTable("avira_health_packages", {
  id: int("id").autoincrement().primaryKey(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  name: varchar("name", { length: 180 }).notNull(),
  category: varchar("category", { length: 80 }).notNull(),
  description: text("description").notNull(),
  testSlugs: text("testSlugs").notNull(),
  lifeStage: varchar("lifeStage", { length: 255 }),
  isPublished: boolean("isPublished").notNull().default(true),
  isDemo: boolean("isDemo").notNull().default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("avira_packages_published_idx").on(table.isPublished)]);

export const testContent = mysqlTable("avira_test_content", {
  id: int("id").autoincrement().primaryKey(),
  testSlug: varchar("testSlug", { length: 120 }).notNull().unique(),
  overview: text("overview").notNull(),
  orderedFor: text("orderedFor").notNull(),
  symptoms: text("symptoms").notNull(),
  sampleType: varchar("sampleType", { length: 120 }).notNull(),
  fasting: varchar("fasting", { length: 255 }).notNull(),
  preparation: text("preparation").notNull(),
  resultsNote: text("resultsNote").notNull(),
  whenToSeeDoctor: text("whenToSeeDoctor").notNull(),
  managementNote: text("managementNote").notNull(),
  relatedSlugs: text("relatedSlugs").notNull(),
  sources: text("sources").notNull(),
  reviewStatus: varchar("reviewStatus", { length: 60 }).notNull().default("draft_pending_clinician_review"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const enquiries = mysqlTable("avira_enquiries", {
  id: int("id").autoincrement().primaryKey(),
  kind: mysqlEnum("kind", ["contact", "partner"]).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  organisation: varchar("organisation", { length: 180 }),
  city: varchar("city", { length: 100 }),
  topic: varchar("topic", { length: 100 }).notNull(),
  message: text("message").notNull(),
  consentedAt: timestamp("consentedAt").notNull(),
  status: mysqlEnum("status", ["new", "reviewing", "closed"]).notNull().default("new"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("avira_enquiries_status_idx").on(table.status), index("avira_enquiries_created_idx").on(table.createdAt)]);

/** A request for follow-up only. It cannot represent a confirmed provider/slot/appointment. */
export const bookingRequests = mysqlTable("avira_booking_requests", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
  itemType: mysqlEnum("itemType", ["test", "package"]).notNull(),
  itemSlug: varchar("itemSlug", { length: 120 }).notNull(),
  itemName: varchar("itemName", { length: 180 }).notNull(),
  city: varchar("city", { length: 100 }),
  consentedAt: timestamp("consentedAt").notNull(),
  status: mysqlEnum("status", ["new", "reviewing", "closed"]).notNull().default("new"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("avira_booking_user_idx").on(table.userId), index("avira_booking_status_idx").on(table.status)]);

/** Customer-owned account profile; this is not a clinical or health profile. */
export const customerProfiles = mysqlTable("customer_profiles", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  fullName: varchar("fullName", { length: 180 }).notNull(),
  phone: varchar("phone", { length: 16 }).notNull(),
  preferredCity: varchar("preferredCity", { length: 100 }),
  marketingConsent: boolean("marketingConsent").notNull().default(false),
  marketingConsentedAt: timestamp("marketingConsentedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("customer_profiles_user_uq").on(table.userId), foreignKey({ name: "customer_profiles_user_fk", columns: [table.userId], foreignColumns: [users.id] }).onDelete("cascade")]);

/** Customer-owned postal addresses; deleted rows are retained only as soft-deleted records. */
export const customerAddresses = mysqlTable("customer_addresses", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  label: varchar("label", { length: 60 }).notNull(),
  line1: varchar("line1", { length: 200 }).notNull(),
  line2: varchar("line2", { length: 200 }),
  city: varchar("city", { length: 100 }).notNull(),
  state: varchar("state", { length: 100 }).notNull(),
  postalCode: varchar("postalCode", { length: 6 }).notNull(),
  isDefault: boolean("isDefault").notNull().default(false),
  deletedAt: timestamp("deletedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("customer_addresses_user_idx").on(table.userId), index("customer_addresses_active_idx").on(table.userId, table.deletedAt), foreignKey({ name: "customer_addresses_user_fk", columns: [table.userId], foreignColumns: [users.id] }).onDelete("cascade")]);

/** Lab records are separate from private partner applications until verified contracts and identity mapping exist. */
export const labs = mysqlTable("avira_labs", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 180 }).notNull(),
  city: varchar("city", { length: 100 }).notNull(),
  status: mysqlEnum("status", ["pending", "approved", "suspended"]).notNull().default("pending"),
  accreditationText: varchar("accreditationText", { length: 500 }),
  accreditationVerifiedAt: timestamp("accreditationVerifiedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_labs_name_city_uq").on(table.name, table.city), index("avira_labs_status_city_idx").on(table.status, table.city)]);

export const labLocations = mysqlTable("avira_lab_locations", {
  id: int("id").autoincrement().primaryKey(), labId: int("labId").notNull(), name: varchar("name", { length: 180 }).notNull(), address: varchar("address", { length: 500 }).notNull(), city: varchar("city", { length: 100 }).notNull(), postalCode: varchar("postalCode", { length: 6 }).notNull(), isActive: boolean("isActive").notNull().default(true), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("avira_lab_locations_lab_idx").on(table.labId), index("avira_lab_locations_city_idx").on(table.city, table.isActive), foreignKey({ name: "avira_lab_locations_lab_fk", columns: [table.labId], foreignColumns: [labs.id] }).onDelete("cascade")]);

export const labTests = mysqlTable("avira_lab_tests", {
  id: int("id").autoincrement().primaryKey(), labId: int("labId").notNull(), testSlug: varchar("testSlug", { length: 120 }).notNull(), priceInr: decimal("priceInr", { precision: 10, scale: 2 }), currency: varchar("currency", { length: 3 }).notNull().default("INR"), source: varchar("source", { length: 300 }), lastVerifiedAt: timestamp("lastVerifiedAt"), isActive: boolean("isActive").notNull().default(true), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_lab_tests_lab_slug_uq").on(table.labId, table.testSlug), index("avira_lab_tests_slug_idx").on(table.testSlug, table.isActive), index("avira_lab_tests_fresh_idx").on(table.lastVerifiedAt, table.isActive), foreignKey({ name: "avira_lab_tests_lab_fk", columns: [table.labId], foreignColumns: [labs.id] }).onDelete("cascade")]);

export const labSlots = mysqlTable("avira_lab_slots", {
  id: int("id").autoincrement().primaryKey(), labLocationId: int("labLocationId").notNull(), startsAt: timestamp("startsAt").notNull(), endsAt: timestamp("endsAt").notNull(), capacity: int("capacity").notNull(), reservedCount: int("reservedCount").notNull().default(0), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_lab_slots_loc_time_uq").on(table.labLocationId, table.startsAt), index("avira_lab_slots_location_time_idx").on(table.labLocationId, table.startsAt), foreignKey({ name: "avira_lab_slots_location_fk", columns: [table.labLocationId], foreignColumns: [labLocations.id] }).onDelete("cascade")]);

export const bookings = mysqlTable("avira_bookings", {
  id: int("id").autoincrement().primaryKey(), userId: int("userId").notNull(), labId: int("labId").notNull(), labLocationId: int("labLocationId").notNull(), labTestId: int("labTestId"), testSlug: varchar("testSlug", { length: 120 }).notNull(), slotId: int("slotId").notNull(), addressId: int("addressId"), status: mysqlEnum("status", ["requested", "slot_reserved", "payment_pending", "confirmed", "sample_collected", "report_ready", "cancelled", "failed", "expired"]).notNull().default("requested"), priceInrSnapshot: decimal("priceInrSnapshot", { precision: 10, scale: 2 }).notNull(), priceSource: varchar("priceSource", { length: 300 }).notNull(), priceVerifiedAt: timestamp("priceVerifiedAt").notNull(), idempotencyKey: varchar("idempotencyKey", { length: 120 }).notNull(), expiresAt: timestamp("expiresAt").notNull(), slotReleasedAt: timestamp("slotReleasedAt"), cancelledAt: timestamp("cancelledAt"), cancelReason: varchar("cancelReason", { length: 80 }), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_bookings_user_key_uq").on(table.userId, table.idempotencyKey), index("avira_bookings_user_status_idx").on(table.userId, table.status), index("avira_bookings_expiry_idx").on(table.status, table.expiresAt), foreignKey({ name: "avira_bookings_user_fk", columns: [table.userId], foreignColumns: [users.id] }).onDelete("cascade"), foreignKey({ name: "avira_bookings_lab_fk", columns: [table.labId], foreignColumns: [labs.id] }).onDelete("restrict"), foreignKey({ name: "avira_bookings_location_fk", columns: [table.labLocationId], foreignColumns: [labLocations.id] }).onDelete("restrict"), foreignKey({ name: "avira_bookings_test_fk", columns: [table.labTestId], foreignColumns: [labTests.id] }).onDelete("set null"), foreignKey({ name: "avira_bookings_slot_fk", columns: [table.slotId], foreignColumns: [labSlots.id] }).onDelete("restrict"), foreignKey({ name: "avira_bookings_address_fk", columns: [table.addressId], foreignColumns: [customerAddresses.id] }).onDelete("set null")]);

export const bookingEvents = mysqlTable("avira_booking_events", {
  id: int("id").autoincrement().primaryKey(), bookingId: int("bookingId").notNull(), fromStatus: varchar("fromStatus", { length: 30 }), toStatus: varchar("toStatus", { length: 30 }).notNull(), actorType: mysqlEnum("actorType", ["user", "admin", "system"]).notNull(), createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("avira_booking_events_booking_idx").on(table.bookingId, table.createdAt), foreignKey({ name: "avira_booking_events_booking_fk", columns: [table.bookingId], foreignColumns: [bookings.id] }).onDelete("cascade")]);

export const payments = mysqlTable("avira_payments", {
  id: int("id").autoincrement().primaryKey(), bookingId: int("bookingId").notNull(), userId: int("userId").notNull(), provider: varchar("provider", { length: 32 }).notNull(), providerOrderId: varchar("providerOrderId", { length: 160 }).notNull(), providerPaymentId: varchar("providerPaymentId", { length: 160 }), amountMinor: int("amountMinor").notNull(), currency: varchar("currency", { length: 3 }).notNull().default("INR"), status: mysqlEnum("status", ["created", "authorized", "captured", "failed", "refunded", "partially_refunded", "needs_review"]).notNull().default("created"), idempotencyKey: varchar("idempotencyKey", { length: 120 }).notNull(), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_payments_idem_uq").on(table.idempotencyKey), index("avira_payments_booking_idx").on(table.bookingId, table.status), index("avira_payments_user_idx").on(table.userId, table.createdAt), index("avira_payments_review_idx").on(table.status, table.updatedAt), foreignKey({ name: "avira_payments_booking_fk", columns: [table.bookingId], foreignColumns: [bookings.id] }).onDelete("restrict"), foreignKey({ name: "avira_payments_user_fk", columns: [table.userId], foreignColumns: [users.id] }).onDelete("cascade")]);

export const paymentEvents = mysqlTable("avira_payment_events", {
  id: int("id").autoincrement().primaryKey(), paymentId: int("paymentId"), provider: varchar("provider", { length: 32 }).notNull(), providerEventId: varchar("providerEventId", { length: 180 }).notNull(), type: varchar("type", { length: 80 }).notNull(), status: varchar("status", { length: 32 }), amountMinor: int("amountMinor"), currency: varchar("currency", { length: 3 }), receivedAt: timestamp("receivedAt").defaultNow().notNull(), processedAt: timestamp("processedAt"),
}, table => [uniqueIndex("avira_payment_events_provider_evt_uq").on(table.providerEventId), index("avira_payment_events_payment_idx").on(table.paymentId, table.receivedAt), foreignKey({ name: "avira_payment_events_payment_fk", columns: [table.paymentId], foreignColumns: [payments.id] }).onDelete("set null")]);

export const refunds = mysqlTable("avira_refunds", {
  id: int("id").autoincrement().primaryKey(), paymentId: int("paymentId").notNull(), providerRefundId: varchar("providerRefundId", { length: 160 }), amountMinor: int("amountMinor").notNull(), status: mysqlEnum("status", ["created", "processed", "failed", "needs_review"]).notNull().default("created"), reasonCode: varchar("reasonCode", { length: 80 }).notNull(), requestedByType: mysqlEnum("requestedByType", ["user", "admin", "system"]).notNull(), idempotencyKey: varchar("idempotencyKey", { length: 120 }).notNull(), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_refunds_idem_uq").on(table.idempotencyKey), index("avira_refunds_payment_idx").on(table.paymentId, table.createdAt), foreignKey({ name: "avira_refunds_payment_fk", columns: [table.paymentId], foreignColumns: [payments.id] }).onDelete("restrict")]);

/** Application status grants access only through the server-side partnerProcedure. */
export const partnerApplications = mysqlTable("avira_partner_applications", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
  organisationName: varchar("organisationName", { length: 180 }).notNull(),
  businessEmail: varchar("businessEmail", { length: 320 }).notNull(),
  city: varchar("city", { length: 100 }).notNull(),
  servicesOverview: varchar("servicesOverview", { length: 800 }).notNull(),
  status: mysqlEnum("status", ["pending", "reviewing", "approved", "rejected", "suspended"]).notNull().default("pending"),
  consentedAt: timestamp("consentedAt").notNull(),
  reviewedByUserId: int("reviewedByUserId").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewedAt"),
  reviewNote: varchar("reviewNote", { length: 1000 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_partner_user_unique").on(table.userId), index("avira_partner_status_idx").on(table.status)]);

/** Partner-entered locations remain private to the approved partner and AVIRA admins. */
export const partnerLocations = mysqlTable("avira_partner_locations", {
  id: int("id").autoincrement().primaryKey(),
  applicationId: int("applicationId").notNull(),
  name: varchar("name", { length: 180 }).notNull(),
  address: varchar("address", { length: 500 }).notNull(),
  city: varchar("city", { length: 100 }).notNull(),
  postalCode: varchar("postalCode", { length: 12 }).notNull(),
  isActive: boolean("isActive").notNull().default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("avira_partner_locations_application_idx").on(table.applicationId), foreignKey({ name: "avira_partner_locations_app_fk", columns: [table.applicationId], foreignColumns: [partnerApplications.id] }).onDelete("cascade")]);

/** Partner-entered service names/prices are internal drafts, never public customer pricing. */
export const partnerServices = mysqlTable("avira_partner_services", {
  id: int("id").autoincrement().primaryKey(),
  applicationId: int("applicationId").notNull(),
  name: varchar("name", { length: 180 }).notNull(),
  description: varchar("description", { length: 800 }).notNull(),
  priceInr: decimal("priceInr", { precision: 10, scale: 2 }).notNull(),
  isActive: boolean("isActive").notNull().default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("avira_partner_services_application_idx").on(table.applicationId), foreignKey({ name: "avira_partner_services_app_fk", columns: [table.applicationId], foreignColumns: [partnerApplications.id] }).onDelete("cascade")]);

/** Stores only an admin's action and record identifier, never form contents. */
export const adminAuditLog = mysqlTable("avira_admin_audit", {
  id: int("id").autoincrement().primaryKey(),
  actorUserId: int("actorUserId").notNull(),
  action: varchar("action", { length: 80 }).notNull(),
  entityType: varchar("entityType", { length: 40 }).notNull(),
  entityId: int("entityId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("avira_audit_entity_idx").on(table.entityType, table.entityId)]);

/** Notification delivery queue; payload stores only template-safe references/status values, never recipient PII. */
export const notificationPreferences = mysqlTable("avira_notification_preferences", {
  id: int("id").autoincrement().primaryKey(), userId: int("userId").notNull(), emailServiceEnabled: boolean("emailServiceEnabled").notNull().default(false), emailMarketingEnabled: boolean("emailMarketingEnabled").notNull().default(false), consentVersion: varchar("consentVersion", { length: 40 }), consentedAt: timestamp("consentedAt"), withdrawnAt: timestamp("withdrawnAt"), unsubscribeTokenHash: varchar("unsubscribeTokenHash", { length: 64 }), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_notify_pref_user_uq").on(table.userId), foreignKey({ name: "avira_notify_pref_user_fk", columns: [table.userId], foreignColumns: [users.id] }).onDelete("cascade")]);

export const notificationOutbox = mysqlTable("avira_notification_outbox", {
  id: int("id").autoincrement().primaryKey(), type: mysqlEnum("type", ["booking_confirmation", "payment_status", "booking_cancellation", "report_ready", "partner_approved", "partner_rejected"]).notNull(), recipientRef: varchar("recipientRef", { length: 160 }).notNull(), payload: text("payload").notNull(), status: mysqlEnum("status", ["pending", "processing", "sent", "failed", "suppressed"]).notNull().default("pending"), attempts: int("attempts").notNull().default(0), nextAttemptAt: timestamp("nextAttemptAt").notNull().defaultNow(), leaseUntil: timestamp("leaseUntil"), idempotencyKey: varchar("idempotencyKey", { length: 160 }).notNull(), lastErrorCode: varchar("lastErrorCode", { length: 40 }), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_notify_idem_uq").on(table.idempotencyKey), index("avira_notify_due_idx").on(table.status, table.nextAttemptAt), index("avira_notify_recipient_idx").on(table.recipientRef, table.createdAt)]);

export const consentRecords = mysqlTable("avira_consent_records", {
  id: int("id").autoincrement().primaryKey(), userId: int("userId").notNull(), category: mysqlEnum("category", ["email_service", "email_marketing", "privacy_notice", "data_processing"]).notNull(), noticeVersion: varchar("noticeVersion", { length: 40 }).notNull(), status: mysqlEnum("status", ["granted", "withdrawn"]).notNull(), occurredAt: timestamp("occurredAt").notNull(), createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("avira_consent_user_idx").on(table.userId, table.category, table.occurredAt), foreignKey({ name: "avira_consent_user_fk", columns: [table.userId], foreignColumns: [users.id] }).onDelete("cascade")]);

export const reports = mysqlTable("avira_reports", {
  id: int("id").autoincrement().primaryKey(), bookingId: int("bookingId").notNull(), userId: int("userId").notNull(), storageKey: varchar("storageKey", { length: 240 }).notNull(), mime: varchar("mime", { length: 100 }).notNull(), size: int("size").notNull(), checksum: varchar("checksum", { length: 64 }).notNull(), uploadedBy: int("uploadedBy").notNull(), status: mysqlEnum("status", ["quarantined", "clean", "rejected", "deletion_pending", "deleted"]).notNull().default("quarantined"), legalHold: boolean("legalHold").notNull().default(false), retainUntil: timestamp("retainUntil").notNull(), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_report_key_uq").on(table.storageKey), index("avira_report_booking_idx").on(table.bookingId, table.status), index("avira_report_retention_idx").on(table.status, table.retainUntil), foreignKey({ name: "avira_report_booking_fk", columns: [table.bookingId], foreignColumns: [bookings.id] }).onDelete("restrict"), foreignKey({ name: "avira_report_user_fk", columns: [table.userId], foreignColumns: [users.id] }).onDelete("cascade"), foreignKey({ name: "avira_report_uploader_fk", columns: [table.uploadedBy], foreignColumns: [users.id] }).onDelete("restrict")]);

export const partnerDocuments = mysqlTable("avira_partner_documents", {
  id: int("id").autoincrement().primaryKey(), partnerId: int("partnerId").notNull(), documentType: mysqlEnum("documentType", ["nabl_certificate", "laboratory_licence", "identity_document", "other_credential"]).notNull(), storageKey: varchar("storageKey", { length: 240 }).notNull(), mime: varchar("mime", { length: 100 }).notNull(), size: int("size").notNull(), checksum: varchar("checksum", { length: 64 }).notNull(), status: mysqlEnum("status", ["submitted", "accepted", "rejected"]).notNull().default("submitted"), reviewer: int("reviewer"), note: varchar("note", { length: 1000 }), submittedAt: timestamp("submittedAt").notNull().defaultNow(), reviewedAt: timestamp("reviewedAt"), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_partner_doc_key_uq").on(table.storageKey), index("avira_partner_doc_queue_idx").on(table.status, table.submittedAt), index("avira_partner_doc_owner_idx").on(table.partnerId, table.createdAt), foreignKey({ name: "avira_partner_doc_owner_fk", columns: [table.partnerId], foreignColumns: [partnerApplications.id] }).onDelete("cascade"), foreignKey({ name: "avira_partner_doc_reviewer_fk", columns: [table.reviewer], foreignColumns: [users.id] }).onDelete("set null")]);

export const privateDocumentAccess = mysqlTable("avira_private_document_access", {
  id: int("id").autoincrement().primaryKey(), actorUserId: int("actorUserId"), documentType: mysqlEnum("documentType", ["report", "partner_document"]).notNull(), documentId: int("documentId").notNull(), action: mysqlEnum("action", ["upload", "download", "review", "delete"]).notNull(), result: mysqlEnum("result", ["allowed", "denied", "failed"]).notNull(), requestId: varchar("requestId", { length: 64 }), createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("avira_doc_access_doc_idx").on(table.documentType, table.documentId, table.createdAt), index("avira_doc_access_actor_idx").on(table.actorUserId, table.createdAt), foreignKey({ name: "avira_doc_access_user_fk", columns: [table.actorUserId], foreignColumns: [users.id] }).onDelete("restrict")]);

export const privacyRequests = mysqlTable("avira_privacy_requests", {
  id: int("id").autoincrement().primaryKey(), userId: int("userId").notNull(), requestType: mysqlEnum("requestType", ["export", "deletion", "consent_withdrawal"]).notNull(), status: mysqlEnum("status", ["pending", "processing", "completed", "rejected"]).notNull().default("pending"), noteCode: varchar("noteCode", { length: 80 }), completedAt: timestamp("completedAt"), createdAt: timestamp("createdAt").defaultNow().notNull(), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [index("avira_privacy_req_user_idx").on(table.userId, table.createdAt), index("avira_privacy_req_due_idx").on(table.status, table.createdAt), foreignKey({ name: "avira_privacy_req_user_fk", columns: [table.userId], foreignColumns: [users.id] }).onDelete("cascade")]);

export const partnerDocumentReviews = mysqlTable("avira_partner_document_reviews", {
  id: int("id").autoincrement().primaryKey(), documentId: int("documentId").notNull(), reviewerUserId: int("reviewerUserId").notNull(), decision: mysqlEnum("decision", ["accepted", "rejected"]).notNull(), note: varchar("note", { length: 1000 }), createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [index("avira_partner_doc_review_idx").on(table.documentId, table.createdAt), foreignKey({ name: "avira_partner_doc_review_doc_fk", columns: [table.documentId], foreignColumns: [partnerDocuments.id] }).onDelete("cascade"), foreignKey({ name: "avira_partner_doc_review_user_fk", columns: [table.reviewerUserId], foreignColumns: [users.id] }).onDelete("restrict")]);

const longBlob = customType<{ data: Buffer; driverData: Buffer }>({ dataType() { return "longblob"; } });

/** Manual-UPI report purchases: an admin uploads a PDF for a verified customer, the customer pays by UPI and submits the UTR, an admin approves. */
export const reportOrders = mysqlTable("avira_report_orders", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 200 }).notNull(),
  fileName: varchar("fileName", { length: 180 }).notNull(),
  fileSize: int("fileSize").notNull(),
  amountMinor: int("amountMinor").notNull(),
  status: mysqlEnum("status", ["awaiting_payment", "pending_review", "paid", "rejected"]).notNull().default("awaiting_payment"),
  utr: varchar("utr", { length: 40 }),
  utrSubmittedAt: timestamp("utrSubmittedAt"),
  reviewedByUserId: int("reviewedByUserId"),
  reviewedAt: timestamp("reviewedAt"),
  reviewNote: varchar("reviewNote", { length: 500 }),
  createdByUserId: int("createdByUserId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [uniqueIndex("avira_report_orders_utr_uq").on(table.utr), index("avira_report_orders_user_idx").on(table.userId, table.createdAt), index("avira_report_orders_status_idx").on(table.status, table.createdAt)]);

export const reportOrderFiles = mysqlTable("avira_report_order_files", {
  orderId: int("orderId").primaryKey().references(() => reportOrders.id, { onDelete: "cascade" }),
  content: longBlob("content").notNull(),
  sha256: varchar("sha256", { length: 64 }).notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type PartnerApplication = typeof partnerApplications.$inferSelect;
