import { redact, type LogMeta } from "./logger";

export type ErrorEvent = {
  error: unknown;
  requestId?: string;
  context?: LogMeta;
};

export interface ErrorTracker {
  captureException(event: ErrorEvent): void;
}

class NoopErrorTracker implements ErrorTracker {
  captureException(_event: ErrorEvent): void {}
}

class SentryStyleTracker implements ErrorTracker {
  constructor(private readonly dsn: string) {}
  captureException(event: ErrorEvent): void {
    // The adapter deliberately does not make a network call. A provider SDK can be
    // attached here later without changing call sites or sending raw PII.
    void this.dsn;
    void redact(event);
  }
}

export function createErrorTracker(env: NodeJS.ProcessEnv = process.env): ErrorTracker {
  return env.AVIRA_ERROR_TRACKING_DSN ? new SentryStyleTracker(env.AVIRA_ERROR_TRACKING_DSN) : new NoopErrorTracker();
}
