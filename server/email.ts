import { logger } from "./_core/logger";
import { WAITLIST_INTEREST_LABELS, type WaitlistInterest } from "../shared/waitlist";

export type SharedEmailMessage =
  | { kind: "verify_email" | "password_reset"; to: string; token: string; origin: string }
  | { kind: "login_code"; to: string; code: string }
  | { kind: "waitlist_confirmation"; to: string; withdrawUrl: string }
  | { kind: "waitlist_admin"; to: string; name: string; postalCode: string; interest: WaitlistInterest; adminUrl: string };

export type SharedEmailResult = { accepted: true } | { accepted: false };

const SUBJECTS = {
  verify_email: "Verify your AVIRA email address",
  password_reset: "Reset your AVIRA password",
  login_code: "Your AVIRA sign-in code",
  waitlist_confirmation: "Your AVIRA request was received",
  waitlist_admin: "New AVIRA waitlist request",
} as const;

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function buildSharedEmail(message: SharedEmailMessage): { subject: string; text: string; html: string } {
  const subject = SUBJECTS[message.kind];
  if (message.kind === "verify_email" || message.kind === "password_reset") {
    const verify = message.kind === "verify_email";
    const url = `${message.origin.replace(/\/$/, "")}/login?${verify ? "verify" : "reset"}=${encodeURIComponent(message.token)}`;
    const action = verify ? "verify your AVIRA email address" : "reset your AVIRA password";
    return { subject, text: `Use this link to ${action}: ${url}\n\nThe link is single-use and expires soon. If you did not request this, ignore this email.`, html: `<p>Use the link below to ${action}:</p><p><a href="${escapeHtml(url)}">${escapeHtml(subject)}</a></p><p>The link is single-use and expires soon. If you did not request this, ignore this email.</p>` };
  }
  if (message.kind === "login_code") {
    return { subject, text: `Your AVIRA sign-in code is ${message.code}. It expires in 10 minutes and can be used once. If you did not request it, you can ignore this email.`, html: `<p>Your AVIRA sign-in code is <strong>${escapeHtml(message.code)}</strong>.</p><p>It expires in 10 minutes and can be used once. If you did not request it, you can ignore this email.</p>` };
  }
  if (message.kind === "waitlist_confirmation") {
    return { subject, text: `Your AVIRA request was received. To withdraw and delete it, open this private link and press the delete button: ${message.withdrawUrl}\n\nOpening the link alone does not delete your request.`, html: `<p>Your AVIRA request was received.</p><p>To withdraw and delete it, <a href="${escapeHtml(message.withdrawUrl)}">open this private link</a> and press the delete button. Opening the link alone does not delete your request.</p>` };
  }
  if (message.kind !== "waitlist_admin") throw new Error("Unsupported shared email kind");
  const interest = WAITLIST_INTEREST_LABELS[message.interest];
  return {
    subject,
    text: `Name: ${message.name}\nPIN code: ${message.postalCode}\nInterest: ${interest}\nReview in the authenticated AVIRA admin dashboard: ${message.adminUrl}`,
    html: `<p>Name: ${escapeHtml(message.name)}</p><p>PIN code: ${escapeHtml(message.postalCode)}</p><p>Interest: ${escapeHtml(interest)}</p><p><a href="${escapeHtml(message.adminUrl)}">Review in the authenticated AVIRA admin dashboard</a></p>`,
  };
}

/** Sends through Resend with a hard 10-second timeout. It never throws or logs recipient addresses. */
export async function sendSharedEmail(message: SharedEmailMessage, options: {
  env?: NodeJS.ProcessEnv;
  fetcher?: typeof fetch;
  timeoutMs?: number;
} = {}): Promise<SharedEmailResult> {
  const env = options.env ?? process.env;
  const kind = message.kind;
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.PASSWORD_EMAIL_FROM?.trim();
  const logFailure = (reason: string, detail: Record<string, string | number> = {}) => {
    try { logger.warn("email.delivery_failed", { kind, reason, ...detail }); } catch { /* logging must not break email callers */ }
  };
  if ((env.PASSWORD_EMAIL_PROVIDER ?? "disabled").trim().toLowerCase() !== "resend" || !apiKey || !from || !/^\S+@\S+\.\S+$/.test(message.to)) {
    logFailure("configuration_or_address_invalid");
    return { accepted: false };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.min(10_000, Math.max(1, options.timeoutMs ?? 10_000)));
  timeout.unref?.();
  try {
    const content = buildSharedEmail(message);
    const response = await (options.fetcher ?? fetch)("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [message.to], subject: content.subject, text: content.text, html: content.html }),
      signal: controller.signal,
    });
    if (!response.ok) {
      // Log only the HTTP status and Resend's short error name (e.g. "validation_error"), never the message
      // body, because it can contain email addresses.
      const detail: Record<string, string | number> = { status: response.status };
      try {
        const body = await response.json() as { name?: unknown };
        if (typeof body?.name === "string" && /^[a-z_]{1,64}$/.test(body.name)) detail.providerError = body.name;
      } catch { /* the body is optional diagnostics */ }
      logFailure("provider_rejected", detail);
      return { accepted: false };
    }
    return { accepted: true };
  } catch (error) {
    logFailure(error instanceof Error && error.name === "AbortError" ? "timeout" : "provider_error");
    return { accepted: false };
  } finally {
    clearTimeout(timeout);
  }
}
