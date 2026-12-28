/** Why the Claude API is refusing the import (what the admin can do about it). */
export type ImportRefusal = "no_credit" | "invalid_key" | "no_access" | "busy";

/**
 * Reads the note job-import leaves on a post it put back unread
 * ("anthropic <status>: <body>"). Null when the note is about the post, not
 * about our account. Mirrors modelFailure() in _shared/job-import.ts.
 */
export function importRefusal(
  reason: string | null | undefined,
): ImportRefusal | null {
  const m = /^anthropic (\d{3})\b/.exec(reason ?? "");
  if (!m) return null;
  const status = Number(m[1]);
  if (status === 402 || /credit balance|billing|usage limit/i.test(reason!))
    return "no_credit";
  if (status === 401) return "invalid_key";
  if (status === 403 || status === 404 || /data retention/i.test(reason!))
    return "no_access";
  if (status === 429 || status >= 500) return "busy";
  return null;
}
