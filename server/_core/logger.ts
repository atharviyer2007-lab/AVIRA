import { randomUUID } from "node:crypto";

type LogLevel = "debug" | "info" | "warn" | "error";
export type LogMeta = Record<string, unknown>;
const REDACTED = "[REDACTED]";
const SENSITIVE_KEY = /(authorization|auth|cookie|csrf|token|secret|password|api[-_]?key|email|phone|mobile|name|body|form|raw|credential|openId|accessToken|refreshToken|address|line1|line2|city|state|postal|label)/i;
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const BEARER = /\bBearer\s+[A-Z0-9._~+/=-]+/gi;
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;
const PHONE = /(?<![\da-f])(?:\+?\d[\d\s().]{8,}\d|\d{10,})(?![\da-f])/gi;

function redactString(value: string): string {
  return value
    .replace(BEARER, "Bearer ${REDACTED}")
    .replace(JWT, REDACTED)
    .replace(EMAIL, REDACTED)
    .replace(PHONE, REDACTED);
}

export function redact(value: unknown, key?: string): unknown {
  if (key && SENSITIVE_KEY.test(key)) return REDACTED;
  if (value instanceof Error) return { name: value.name, message: redactString(value.message) };
  if (typeof value === "string") return redactString(value);
  if (Array.isArray(value)) return value.map(item => redact(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([childKey, childValue]) => [childKey, redact(childValue, childKey)]));
  }
  return value;
}

export function serializeLog(level: LogLevel, message: string, meta: LogMeta = {}): string {
  const safeMeta = redact(meta);
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    message: redactString(message),
    ...(safeMeta && typeof safeMeta === "object" && !Array.isArray(safeMeta) ? safeMeta : {}),
  });
}

function write(level: LogLevel, message: string, meta: LogMeta = {}): void {
  const line = `${serializeLog(level, message, meta)}\n`;
  (level === "error" ? process.stderr : process.stdout).write(line);
}

export const logger = {
  debug: (message: string, meta?: LogMeta) => write("debug", message, meta),
  info: (message: string, meta?: LogMeta) => write("info", message, meta),
  warn: (message: string, meta?: LogMeta) => write("warn", message, meta),
  error: (message: string, meta?: LogMeta) => write("error", message, meta),
};

export function requestId(): string {
  return randomUUID();
}
