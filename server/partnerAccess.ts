import { TRPCError } from "@trpc/server";
import type { PartnerApplication } from "../drizzle/schema";

/** Require the authenticated applicant's own application to be approved. */
export function requireOwnedApprovedPartner(userId: number, application: PartnerApplication | null | undefined): PartnerApplication {
  if (!application || application.userId !== userId || application.status !== "approved") {
    throw new TRPCError({ code: "FORBIDDEN", message: "An approved AVIRA partner account is required." });
  }
  return application;
}
