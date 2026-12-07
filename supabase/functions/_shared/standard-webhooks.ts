// Standard Webhooks signature check (https://www.standardwebhooks.com), the
// scheme Supabase Auth hooks sign with: headers webhook-id /
// webhook-timestamp / webhook-signature, HMAC-SHA256 over
// "<id>.<timestamp>.<raw body>", keyed by the base64 part of "v1,whsec_…".
//
// Pure (no env, no I/O) so it can be unit-tested; send-sms-hook passes its
// secret in. Kept on WebCrypto only — runs the same in Deno and Node.

import { timingSafeEqual } from "./timing-safe.ts";

/** How far a timestamp may be from now before the call counts as a replay. */
export const WEBHOOK_TOLERANCE_SECONDS = 300;

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** The base64 signature the sender should have put in webhook-signature. */
export async function standardWebhookSignature(
  secret: string,
  id: string,
  timestamp: string,
  rawBody: string,
): Promise<string> {
  const secretB64 = secret.replace(/^v1,?\s*whsec_/, "");
  const key = await crypto.subtle.importKey(
    "raw",
    base64ToBytes(secretB64),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${id}.${timestamp}.${rawBody}`),
  );
  return bytesToBase64(new Uint8Array(sig));
}

/**
 * True only for a call signed with [secret], carrying all three headers and
 * a timestamp within the tolerance of [nowSeconds]. Fails closed: no secret,
 * a missing header, a malformed secret or timestamp — all false.
 */
export async function verifyStandardWebhook(
  headers: Headers,
  rawBody: string,
  secret: string | undefined | null,
  nowSeconds: number = Date.now() / 1000,
): Promise<boolean> {
  if (!secret) return false;
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const sigHeader = headers.get("webhook-signature");
  if (!id || !timestamp || !sigHeader) return false;

  // Digits only: parseInt would read "1700000000abc" as a valid time.
  if (!/^\d+$/.test(timestamp)) return false;
  const ts = Number(timestamp);
  if (Math.abs(nowSeconds - ts) > WEBHOOK_TOLERANCE_SECONDS) return false;

  let expected: string;
  try {
    expected = await standardWebhookSignature(secret, id, timestamp, rawBody);
  } catch {
    return false; // a secret that is not valid base64
  }
  // The header may carry several space-separated "v1,<base64>" entries
  // (key rotation); any one matching is enough. Other versions are ignored.
  return sigHeader.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    return version === "v1" && timingSafeEqual(sig ?? "", expected);
  });
}
