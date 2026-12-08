/**
 * IndexNow key, as the web app serves it at /indexnow-key.txt.
 *
 * Twin of `supabase/functions/_shared/indexnow.ts`: the edge function sends
 * the submissions, this app proves the key is ours. Both read an env named
 * INDEXNOW_KEY, and the two values must match.
 */
export const INDEXNOW_KEY_RE = /^[A-Za-z0-9-]{8,128}$/;

/** The configured key, or null when unset or not in IndexNow's format. */
export function indexNowKey(
  raw: string | undefined = process.env.INDEXNOW_KEY,
): string | null {
  const key = (raw ?? "").trim();
  return INDEXNOW_KEY_RE.test(key) ? key : null;
}
