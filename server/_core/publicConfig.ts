import { getPublicFeatureFlags } from "./featureFlags";

// Only these public values may reach the browser. Never serialize process.env.
export function publicAviraConfig(env: NodeJS.ProcessEnv = process.env) {
  const flags = getPublicFeatureFlags(env);
  return {
    paymentTestMode: flags.BOOKING_ENABLED && flags.PAYMENTS_ENABLED,
    flags,
    googleClientId: env.GOOGLE_CLIENT_ID?.trim() || undefined,
  };
}

export function publicAviraScript(env: NodeJS.ProcessEnv = process.env): string {
  const json = JSON.stringify(publicAviraConfig(env)).replaceAll("<", "\\u003c");
  return `window.__AVIRA_CONFIG__=${json};`;
}
