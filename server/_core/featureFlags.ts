import { z } from "zod";

export const FEATURE_FLAG_NAMES = [
  "BOOKING_ENABLED",
  "PAYMENTS_ENABLED",
  "NOTIFICATIONS_ENABLED",
  "PASSWORD_AUTH_ENABLED",
  "REPORTS_ENABLED",
  "PARTNER_DOCS_ENABLED",
] as const;
export type FeatureFlagName = typeof FEATURE_FLAG_NAMES[number];
export type FeatureFlags = Record<FeatureFlagName, boolean>;

const flagValue = z.preprocess(
  value => typeof value === "string" ? value.trim().toLowerCase() : value === undefined ? "" : value,
  z.enum(["", "0", "1", "false", "true", "off", "on", "no", "yes"]).transform(value => ["1", "true", "on", "yes"].includes(value)),
);

const flagSchema = z.object(Object.fromEntries(FEATURE_FLAG_NAMES.map(name => [name, flagValue])) as Record<FeatureFlagName, typeof flagValue>);

export function getFeatureFlags(env: NodeJS.ProcessEnv = process.env): FeatureFlags {
  const parsed = flagSchema.safeParse(Object.fromEntries(FEATURE_FLAG_NAMES.map(name => [name, env[name]])));
  if (!parsed.success) {
    const names = parsed.error.issues.map(issue => issue.path.join(".")).join(", ");
    throw new Error(`Invalid feature flag configuration: ${names}`);
  }
  return parsed.data as FeatureFlags;
}

export function isFeatureEnabled(name: FeatureFlagName, env: NodeJS.ProcessEnv = process.env): boolean {
  return getFeatureFlags(env)[name];
}

/** This object contains only booleans and is safe to serialize to the browser. */
export function getPublicFeatureFlags(env: NodeJS.ProcessEnv = process.env): FeatureFlags {
  return getFeatureFlags(env);
}
