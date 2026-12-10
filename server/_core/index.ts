import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import { createServer, type Server } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { publicAviraScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic } from "./static";
import { closeDatabase, getDb } from "../db";
import { sql } from "drizzle-orm";
import { requireSameOriginForMutations } from "./originGuard";
import { createErrorTracker, type ErrorTracker } from "./errorTracking";
import { logger, requestId } from "./logger";
import { validateStartupEnv } from "./env";
import { assertPaymentsEnabled, processPaymentWebhookEvent } from "../payments";
import { getPaymentProvider } from "../paymentProvider";
import { consumeSubmissionAllowance } from "../submissionLimit";
import { createPrivateDocumentRouter } from "../privateDocuments";
import { createReportOrderRouter } from "../reportOrders";

export type AppOptions = { dbProbe?: () => Promise<boolean>; errorTracker?: ErrorTracker };

async function defaultDbProbe(): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  await db.execute(sql`SELECT 1`);
  return true;
}

function requestObservability(req: Request, res: Response, next: NextFunction): void {
  const id = requestId();
  res.locals.requestId = id;
  res.setHeader("X-Request-Id", id);
  const started = Date.now();
  res.on("finish", () => logger.info("request.completed", { requestId: id, method: req.method, path: req.path, status: res.statusCode, durationMs: Date.now() - started }));
  next();
}

function expressErrorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  const id = res.locals.requestId as string | undefined;
  logger.error("express.request_failed", { requestId: id, path: req.path, error });
  if (res.headersSent) return;
  res.status(500).json({ error: "Internal server error", requestId: id });
}

export function createApp(options: AppOptions = {}) {
  const app = express();
  const dbProbe = options.dbProbe ?? defaultDbProbe;
  const errorTracker = options.errorTracker ?? createErrorTracker();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    const isDevelopment = process.env.NODE_ENV === "development";
    const cspConnect = isDevelopment ? "'self' ws://localhost:* ws://127.0.0.1:* https://accounts.google.com https://oauth2.googleapis.com" : "'self' https://accounts.google.com https://oauth2.googleapis.com";
    const cspScript = isDevelopment ? "'self' 'unsafe-inline' https://accounts.google.com/gsi/client" : "'self' https://accounts.google.com/gsi/client";
    res.setHeader("Content-Security-Policy", `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob:; font-src 'self' data: https://fonts.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src ${cspScript}; connect-src ${cspConnect}; frame-src https://accounts.google.com`);
    if (process.env.NODE_ENV === "production") res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    next();
  });
  app.use(requestObservability);
  // Signed webhook is the only route that sees raw JSON bytes; never log its body/signature.
  app.post("/api/payments/webhook", express.raw({ type: "application/json", limit: "64kb" }), async (req, res) => {
    try {
      assertPaymentsEnabled();
      const signature = req.header("x-avira-signature") ?? "";
      const provider = getPaymentProvider();
      let events;
      try { events = await provider.parseAndVerifyWebhook(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), signature); }
      catch { res.status(400).json({ error: "Invalid webhook." }); return; }
      if (!await consumeSubmissionAllowance(`payment-webhook:${req.ip}`)) { res.status(429).json({ error: "Webhook rate limit exceeded." }); return; }
      for (const event of events) await processPaymentWebhookEvent(event, provider.id);
      res.status(200).json({ received: true });
    } catch {
      res.status(503).json({ error: "Webhook temporarily unavailable." });
    }
  });
  // Private documents bypass the general JSON parser only to accept bounded raw PDF bodies.
  app.use("/api/private", requireSameOriginForMutations, createPrivateDocumentRouter());
  // Manual-UPI report purchases accept a bounded raw PDF body on the admin upload route only.
  app.use("/api/report-orders", requireSameOriginForMutations, createReportOrderRouter());
  // Keep other request bodies small.
  app.use(express.json({ limit: "128kb" }));
  app.use(express.urlencoded({ limit: "16kb", extended: true }));
  app.get("/api/health", (_req, res) => res.status(200).json({ status: "ok" }));
  app.get("/robots.txt", (_req, res) => {
    const origin = process.env.PUBLIC_APP_ORIGIN?.trim().replace(/\/$/, "");
    res.type("text/plain").send(`User-agent: *\nAllow: /${origin && /^https:\/\//i.test(origin) ? `\nSitemap: ${origin}/sitemap.xml` : ""}\n`);
  });
  app.get("/sitemap.xml", async (_req, res) => {
    const origin = process.env.PUBLIC_APP_ORIGIN?.trim().replace(/\/$/, "");
    if (!origin || !/^https:\/\//i.test(origin)) { res.status(503).type("text/plain").send("Public site origin is not configured."); return; }
    // The current page templates are previews and remain noindex; do not publish placeholder URLs.
    res.set("Cache-Control", "public, max-age=300").type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>`);
  });
  app.get("/api/ready", async (_req, res) => {
    try {
      if (!await dbProbe()) throw new Error("database unavailable");
      res.status(200).json({ status: "ok" });
    } catch (error) {
      logger.warn("readiness.check_failed", { requestId: res.locals.requestId, error });
      res.status(503).json({ status: "not-ok" });
    }
  });
  app.get("/api/avira/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicAviraScript());
  });
  app.use("/api/trpc", requireSameOriginForMutations);
  app.use("/api/trpc", createExpressMiddleware({
    router: appRouter,
    createContext,
    onError({ error, path, ctx }) {
      const id = ctx?.res.locals.requestId as string | undefined;
      logger.error("trpc.request_failed", { requestId: id, path, code: error.code, error: error.message });
      errorTracker.captureException({ error, requestId: id, context: { path, code: error.code } });
    },
  }));
  app.use(expressErrorHandler);
  return app;
}

export async function startServer(): Promise<Server> {
  const config = validateStartupEnv();
  const app = createApp();
  const server = createServer(app);
  if (config.NODE_ENV === "development") {
    const viteModulePath = "./vite";
    const { setupVite } = await import(viteModulePath);
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }
  server.on("error", error => { logger.error("server.failed", { error }); process.exit(1); });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.PORT, "0.0.0.0", () => resolve());
  });
  const shutdown = (signal: NodeJS.Signals) => {
    logger.info("server.shutdown_started", { signal });
    const forceTimer = setTimeout(() => {
      logger.error("server.shutdown_timeout", { signal });
      server.closeAllConnections();
      void closeDatabase().finally(() => process.exit(1));
    }, 25_000);
    forceTimer.unref();
    server.close(async error => {
      clearTimeout(forceTimer);
      try {
        await closeDatabase();
        if (error) {
          logger.error("server.shutdown_failed", { signal, error });
          process.exitCode = 1;
        } else {
          logger.info("server.shutdown_complete", { signal });
        }
      } catch (closeError) {
        logger.error("server.database_close_failed", { signal, error: closeError });
        process.exitCode = 1;
      }
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  logger.info("server.started", { port: config.PORT, environment: config.NODE_ENV });
  return server;
}

if (process.env.NODE_ENV !== "test" && !process.env.VITEST) {
  startServer().catch(error => { logger.error("server.start_failed", { error }); process.exit(1); });
}
