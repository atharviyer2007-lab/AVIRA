import type { NextFunction, Request, Response } from "express";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

function parseAllowedOrigins(value: string | undefined): Set<string> {
  const result = new Set<string>();
  for (const item of (value ?? "").split(",")) {
    const candidate = item.trim();
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === "https:" && parsed.origin === candidate) result.add(candidate);
    } catch {
      // Invalid or non-canonical entries are ignored rather than trusted.
    }
  }
  return result;
}

export function isTrustedMutationOrigin(
  originHeader: string | undefined,
  requestHost: string | undefined,
  development = process.env.NODE_ENV === "development",
  allowedOrigins = process.env.AVIRA_ALLOWED_ORIGINS,
): boolean {
  if (!originHeader || !requestHost) return false;
  try {
    const origin = new URL(originHeader);
    if (origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) return false;
    if (origin.protocol === "https:") {
      if (origin.host.toLowerCase() === requestHost.toLowerCase()) return true;
      return parseAllowedOrigins(allowedOrigins).has(origin.origin);
    }
    if (origin.host.toLowerCase() !== requestHost.toLowerCase()) return false;
    return development && origin.protocol === "http:" && LOCAL_HOSTS.has(origin.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Protect state-changing API requests. */
export function requireSameOriginForMutations(req: Request, res: Response, next: NextFunction): void {
  const unsafe = !["GET", "HEAD", "OPTIONS"].includes(req.method.toUpperCase());
  if (!unsafe || isTrustedMutationOrigin(req.get("Origin"), req.get("Host"))) {
    next();
    return;
  }
  res.status(403).json({ error: "Cross-origin request blocked" });
}
