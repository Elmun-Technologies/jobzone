import * as Sentry from "@sentry/nextjs";
import { minimalError } from "@/lib/analytics/error-report";

// Server diagnostics are independently configured. A public browser key
// must never implicitly enable reporting from authenticated server routes.
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    defaultIntegrations: false,
    skipOpenTelemetrySetup: true,
    sendDefaultPii: false,
    sendClientReports: false,
    beforeSend: minimalError,
    beforeSendTransaction: () => null,
  });
}
