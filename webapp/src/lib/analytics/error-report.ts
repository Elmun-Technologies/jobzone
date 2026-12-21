import type { BrowserOptions } from "@sentry/nextjs";

type BeforeSend = NonNullable<BrowserOptions["beforeSend"]>;

const kinds = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "URIError",
  "AggregateError",
  "NetworkError",
]);

/** Build a minimal report, never a copy of the captured event. In particular,
 * request headers, private paths, user data, messages, breadcrumbs, source
 * context, attachments and trace metadata must not survive this boundary. */
export const minimalError: BeforeSend = (event, hint) => {
  hint.attachments = [];
  const failure = event.exception?.values?.at(-1);
  if (!failure || event.type !== undefined) return null;
  const type = failure.type && kinds.has(failure.type) ? failure.type : "Error";
  const frames = failure.stacktrace?.frames?.slice(-12).map((frame) => {
    // Only compiled chunk hashes are useful as filenames. Never include
    // dynamic URL components, user-home paths or arbitrary function names.
    const chunk =
      /\/(?:static|server)\/chunks\/([a-f0-9_-]{6,64}\.js)(?:[?#]|$)/i.exec(
        frame.filename ?? "",
      );
    return {
      filename: chunk ? "app:///chunks/" + chunk[1] : "app:///bundle.js",
      lineno: Number.isSafeInteger(frame.lineno) ? frame.lineno : undefined,
      colno: Number.isSafeInteger(frame.colno) ? frame.colno : undefined,
    };
  });
  return {
    type: undefined,
    event_id: /^[a-f0-9]{32}$/i.test(event.event_id ?? "")
      ? event.event_id
      : undefined,
    timestamp: Number.isFinite(event.timestamp) ? event.timestamp : undefined,
    level: "error",
    platform: event.platform === "node" ? "node" : "javascript",
    environment: ["development", "preview", "production"].includes(
      event.environment ?? "",
    )
      ? event.environment
      : undefined,
    release: /^[a-f0-9]{7,64}$/i.test(event.release ?? "")
      ? event.release
      : undefined,
    exception: {
      values: [
        {
          type,
          value: type,
          stacktrace: frames?.length ? { frames } : undefined,
        },
      ],
    },
  };
};
