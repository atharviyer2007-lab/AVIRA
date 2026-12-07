import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.string().regex(/^\d+$/, "PORT must be an integer").default("3000").transform(Number).pipe(z.number().int().min(1).max(65535)),
  DATABASE_URL: z.string().min(1).optional(),
  AVIRA_SESSION_AUDIENCE: z.string().min(1).optional(),
  AVIRA_SESSION_SECRET: z.string().min(32, "AVIRA_SESSION_SECRET must be at least 32 characters").optional(),
  PASSWORD_EMAIL_PROVIDER: z.string().optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  PASSWORD_EMAIL_FROM: z.string().min(1).optional(),
  EMAIL_VERIFICATION_REQUIRED: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  ADMIN_NOTIFY_EMAILS: z.string().optional(),
  ADMIN_2FA_ENCRYPTION_KEY: z.string().regex(/^[a-fA-F0-9]{64}$/, "ADMIN_2FA_ENCRYPTION_KEY must be 64 hexadecimal characters").optional(),
  PUBLIC_APP_ORIGIN: z.string().url().optional(),
  AVIRA_ALLOWED_ORIGINS: z.string().optional(),
  RAZORPAY_KEY_ID: z.string().min(1).optional(),
  RAZORPAY_KEY_SECRET: z.string().min(1).optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().min(16).optional(),
  AVIRA_ERROR_TRACKING_DSN: z.string().url().optional(),
});

export type ValidatedEnv = z.infer<typeof envSchema>;
export const REQUIRED_PRODUCTION_ENV = ["AVIRA_SESSION_AUDIENCE", "AVIRA_SESSION_SECRET"] as const;
export const OPTIONAL_ENV = ["DATABASE_URL", "PASSWORD_EMAIL_PROVIDER", "RESEND_API_KEY", "PASSWORD_EMAIL_FROM", "EMAIL_VERIFICATION_REQUIRED", "GOOGLE_CLIENT_ID", "ADMIN_NOTIFY_EMAILS", "ADMIN_2FA_ENCRYPTION_KEY", "PUBLIC_APP_ORIGIN", "AVIRA_ALLOWED_ORIGINS", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "AVIRA_ERROR_TRACKING_DSN"] as const;

function formatIssues(issues: z.ZodIssue[]): string {
  return issues.map(issue => `${issue.path.join(".") || "environment"}: ${issue.message}`).join("; ");
}

export function validateEnv(raw: NodeJS.ProcessEnv = process.env, options: { requireProduction?: boolean } = {}): ValidatedEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`Invalid environment configuration: ${formatIssues(parsed.error.issues)}`);
  const requireProduction = options.requireProduction ?? parsed.data.NODE_ENV === "production";
  if (requireProduction) {
    const missing = REQUIRED_PRODUCTION_ENV.filter(name => !parsed.data[name]);
    if (missing.length) throw new Error(`Missing required production environment variables: ${missing.join(", ")}`);
    if (raw.PASSWORD_AUTH_ENABLED === "true") {
      // With EMAIL_VERIFICATION_REQUIRED=false, sign-up needs no email provider, so Resend settings are optional.
      const verificationValue = parsed.data.EMAIL_VERIFICATION_REQUIRED?.trim().toLowerCase();
      const needsEmailProvider = !(verificationValue === "false" || verificationValue === "0" || verificationValue === "off" || verificationValue === "no");
      const emailMissing = [
        !parsed.data.DATABASE_URL && "DATABASE_URL",
        !parsed.data.PUBLIC_APP_ORIGIN && "PUBLIC_APP_ORIGIN",
        needsEmailProvider && parsed.data.PASSWORD_EMAIL_PROVIDER?.trim().toLowerCase() !== "resend" && "PASSWORD_EMAIL_PROVIDER=resend",
        needsEmailProvider && !parsed.data.RESEND_API_KEY && "RESEND_API_KEY",
        needsEmailProvider && !parsed.data.PASSWORD_EMAIL_FROM && "PASSWORD_EMAIL_FROM",
        !parsed.data.ADMIN_2FA_ENCRYPTION_KEY && "ADMIN_2FA_ENCRYPTION_KEY",
      ].filter((value): value is string => Boolean(value));
      if (emailMissing.length) throw new Error(`Email authentication requires production configuration: ${emailMissing.join(", ")}`);
    }
  }
  return parsed.data;
}

export function validateStartupEnv(raw: NodeJS.ProcessEnv = process.env): ValidatedEnv {
  return validateEnv(raw, { requireProduction: raw.NODE_ENV === "production" });
}

export const ENV = {
  get sessionAudience() { return process.env.AVIRA_SESSION_AUDIENCE ?? ""; },
  get sessionSecret() { return process.env.AVIRA_SESSION_SECRET ?? ""; },
  get databaseUrl() { return process.env.DATABASE_URL ?? ""; },
  get isProduction() { return process.env.NODE_ENV === "production"; },
};
