import { z } from "zod";

export type LabProviderTest = {
  testSlug: string;
  labName: string;
  city: string;
  priceInr: string | null;
  currency: "INR";
  source: string;
  lastVerifiedAt: Date | null;
  isDemo: boolean;
};

export type LabProviderSlot = {
  slotId: string;
  labLocationId: number;
  startsAt: Date;
  endsAt: Date;
  capacity: number;
  reservedCount: number;
  isDemo: boolean;
};

export type LabProvider = {
  readonly name: string;
  readonly isMock: boolean;
  listTests(input?: { city?: string; testSlug?: string }): Promise<LabProviderTest[]>;
  getPrice(input: { city?: string; testSlug: string }): Promise<LabProviderTest | null>;
  listSlots(input: { labLocationId: number; from?: Date; to?: Date }): Promise<LabProviderSlot[]>;
  reserveSlot(input: { slotId: string }): Promise<{ reserved: false; reason: string }>;
  cancelSlot(input: { slotId: string }): Promise<{ cancelled: false; reason: string }>;
};

const citySchema = z.string().trim().max(100).optional();

/** Demo-only adapter. It deliberately returns no actionable price or slot. */
export class MockLabProvider implements LabProvider {
  readonly name = "mock-demo";
  readonly isMock = true as const;
  async listTests(input: { city?: string; testSlug?: string } = {}) {
    citySchema.parse(input.city);
    return [] as LabProviderTest[];
  }
  async getPrice(input: { city?: string; testSlug: string }) {
    citySchema.parse(input.city);
    return null;
  }
  async listSlots(_input: { labLocationId: number; from?: Date; to?: Date }) {
    return [] as LabProviderSlot[];
  }
  async reserveSlot(_input: { slotId: string }) {
    return { reserved: false as const, reason: "Demo provider does not reserve slots." };
  }
  async cancelSlot(_input: { slotId: string }) {
    return { cancelled: false as const, reason: "Demo provider does not cancel slots." };
  }
}

/** Integration boundary only; no outbound request is made until owner credentials/docs exist. */
export class HttpLabProvider implements LabProvider {
  readonly name = "http-disabled";
  readonly isMock = false as const;
  private notConfigured(): never {
    throw new Error("HTTP laboratory provider is not configured.");
  }
  async listTests(_input?: { city?: string; testSlug?: string }) { return this.notConfigured(); }
  async getPrice(_input: { city?: string; testSlug: string }) { return this.notConfigured(); }
  async listSlots(_input: { labLocationId: number; from?: Date; to?: Date }) { return this.notConfigured(); }
  async reserveSlot(_input: { slotId: string }) { return this.notConfigured(); }
  async cancelSlot(_input: { slotId: string }) { return this.notConfigured(); }
}

export function getLabProvider(env: NodeJS.ProcessEnv = process.env): LabProvider {
  return (env.AVIRA_LAB_PROVIDER ?? "mock").toLowerCase() === "http" ? new HttpLabProvider() : new MockLabProvider();
}

export function priceFreshness(lastVerifiedAt: Date | null, maxAgeDays = 30, now = new Date()) {
  if (!lastVerifiedAt) return { status: "unverified" as const, reason: "missing-verification-date" as const };
  const ageMs = now.getTime() - lastVerifiedAt.getTime();
  return ageMs >= maxAgeDays * 86_400_000
    ? { status: "unverified" as const, reason: "stale" as const }
    : { status: "verified" as const, reason: "fresh" as const };
}

export function publicPrice(input: { approved: boolean; priceInr: string | null; source: string | null; lastVerifiedAt: Date | null; isDemo?: boolean }, maxAgeDays = Number(process.env.AVIRA_PRICE_MAX_AGE_DAYS ?? 30), now = new Date()) {
  const freshness = priceFreshness(input.lastVerifiedAt, maxAgeDays, now);
  if (!input.approved || !input.priceInr || !input.source || input.isDemo || freshness.status !== "verified") {
    return { available: false as const, label: "Pricing and availability not available", freshness: "unverified" as const };
  }
  return { available: true as const, priceInr: input.priceInr, currency: "INR" as const, source: input.source, lastVerifiedAt: input.lastVerifiedAt, freshness: "verified" as const };
}
