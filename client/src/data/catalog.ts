// Production builds intentionally ship without fabricated medical catalogue,
// package, or editorial records. Publish only independently verified content
// through the secured admin workflow after clinical and provider review.
export const sampleLabel = "VERIFIED LISTINGS ONLY";

export const categories = [
  "Blood",
  "Hormones",
  "Thyroid",
  "Vitamins",
  "Diabetes",
  "Liver",
  "Kidney",
  "Urine",
  "Fertility",
  "Infection",
  "Women's Health",
  "Pregnancy",
  "Preventive Health",
  "Other",
] as const;

export type TestCategory = (typeof categories)[number];

export type TestListing = {
  slug: string;
  name: string;
  category: TestCategory;
  description: string;
  keywords: string[];
};

export const tests: TestListing[] = [];

export type PackageCategory =
  | "Women's wellness"
  | "Preventive"
  | "Hormonal"
  | "PCOS-related"
  | "Thyroid"
  | "Fertility"
  | "Pregnancy"
  | "Menopause"
  | "Nutrition";

export type HealthPackage = {
  slug: string;
  name: string;
  category: PackageCategory;
  description: string;
  testSlugs: string[];
};

export const packages: HealthPackage[] = [];

export type InsightTopic = { slug: string; name: string; short: string };
export const insightTopics: InsightTopic[] = [];

export type SearchItem = {
  title: string;
  type: string;
  href: string;
  keywords: string[];
};

export const allSearchItems: SearchItem[] = [];
