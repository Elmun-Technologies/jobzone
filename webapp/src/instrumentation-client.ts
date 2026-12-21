import { currentPage } from "@/lib/analytics/privacy";
import { minimalError } from "@/lib/analytics/error-report";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
let initialized = false;

// No automatic listeners, sessions, replay, onRouterTransitionStart tracing
// or console capture. Load the SDK only for an eligible browser error.
async function report(error: unknown) {
  if (!dsn || !(error instanceof Error) || !currentPage()) return;
  if (
    error.name === "AbortError" ||
    error.message.startsWith("ResizeObserver loop")
  )
    return;
  const Sentry = await import("@sentry/nextjs");
  if (!currentPage()) return;
  if (!initialized) {
    Sentry.init({
      dsn,
      environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? "production",
      defaultIntegrations: false,
      sendDefaultPii: false,
      sendClientReports: false,
      transportOptions: {
        fetchOptions: { credentials: "omit", referrerPolicy: "no-referrer" },
      },
      beforeSend(event, hint) {
        return currentPage() ? minimalError(event, hint) : null;
      },
      beforeSendTransaction: () => null,
    });
    initialized = true;
  }
  Sentry.captureException(error);
}

if (dsn && typeof window !== "undefined") {
  window.addEventListener("error", (event) => {
    void report(event.error).catch(() => {});
  });
  window.addEventListener("unhandledrejection", (event) => {
    void report(event.reason).catch(() => {});
  });
}
