export function validateRequired(values: Record<string, string>, labels: Record<string, string>): string | null {
  const missing = Object.entries(values)
    .filter(([, value]) => !value.trim())
    .map(([key]) => labels[key] ?? key);
  return missing.length ? `Please complete the required field${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}.` : null;
}

export function validateEmail(email: string): string | null {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? null : "Please enter a valid email address.";
}

export function consentMessage(consented: boolean): string | null {
  return consented ? null : "Please tick the consent checkbox before submitting.";
}

export function submissionError(error: unknown, subject: string): string {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error ?? "").toLowerCase();
  if (/network|fetch|offline|timeout|failed to fetch|econn|503|502|500/.test(message)) {
    return `We couldn't connect to the AVIRA server to ${subject}. Please check your connection and try again.`;
  }
  return `We couldn't ${subject}. Please try again. If the problem continues, contact the project owner.`;
}
