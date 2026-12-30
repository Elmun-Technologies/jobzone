// Google Indexing API: tell Google a job page was published, so it is crawled
// in minutes instead of whenever Googlebot next reads the sitemap.
//
// Google takes part in neither IndexNow nor sitemap pings, but it runs this
// API for exactly two kinds of page, and JobPosting is one of them
// (https://developers.google.com/search/apis/indexing-api/v3/quickstart).
// Every vacancy page carries JobPosting JSON-LD, so each one qualifies.
//
// Setup (once, by the site owner):
//   1. In Google Cloud, enable "Web Search Indexing API" and create a service
//      account with a JSON key.
//   2. In Search Console, add the service account's e-mail as an Owner of the
//      property for the site's domain.
//   3. `supabase secrets set GOOGLE_INDEXING_SERVICE_ACCOUNT="$(cat key.json)"`.
// Optional: GOOGLE_INDEXING_LOCALES (default "uz,ru") — which locale copies to
// submit. The default quota is 200 publish requests a day, so the English copy
// is left to the sitemap unless the quota is raised.
//
// Without the secret every call is a no-op: nothing is sent, nothing fails.

export const GOOGLE_INDEXING_ENDPOINT =
  "https://indexing.googleapis.com/v3/urlNotifications:publish";
export const GOOGLE_INDEXING_SCOPE = "https://www.googleapis.com/auth/indexing";

const ALL_LOCALES = ["uz", "ru", "en"] as const;
const DEFAULT_LOCALES = ["uz", "ru"];

export interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

/** The service account from its JSON, or null when unset or unusable. */
export function parseServiceAccount(
  raw: string | null | undefined,
): ServiceAccount | null {
  if (!raw?.trim()) return null;
  try {
    const sa = JSON.parse(raw) as Partial<ServiceAccount>;
    if (
      typeof sa.client_email !== "string" || typeof sa.private_key !== "string"
    ) {
      return null;
    }
    return {
      client_email: sa.client_email,
      private_key: sa.private_key,
      token_uri: typeof sa.token_uri === "string" ? sa.token_uri : undefined,
    };
  } catch {
    return null;
  }
}

/** The locales to submit, from a comma list; unknown names are dropped and an
 * empty or missing list means the default (uz, ru). */
export function indexingLocales(raw: string | null | undefined): string[] {
  const picked = (raw ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is (typeof ALL_LOCALES)[number] =>
      (ALL_LOCALES as readonly string[]).includes(s)
    );
  return picked.length > 0 ? [...new Set(picked)] : DEFAULT_LOCALES;
}

/** The absolute URLs of [path] (e.g. `/jobs/<id>`) in [locales] on
 * [siteUrl]; empty unless the site URL is an https origin. */
export function indexingUrls(
  siteUrl: string | null | undefined,
  path: string,
  locales: string[],
): string[] {
  let origin: URL;
  try {
    origin = new URL((siteUrl ?? "").trim());
  } catch {
    return [];
  }
  if (origin.protocol !== "https:") return [];
  const p = path.startsWith("/") ? path : `/${path}`;
  return locales.map((loc) => `${origin.origin}/${loc}${p}`);
}

function b64url(data: Uint8Array | string): string {
  const bytes = typeof data === "string"
    ? new TextEncoder().encode(data)
    : data;
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToPkcs8(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\s+/g, "");
  const bin = atob(body);
  const buf = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf;
}

let cached: { email: string; value: string; exp: number } | null = null;

/** An OAuth2 access token for the Indexing API scope (RS256 JWT bearer
 * grant, signed with Web Crypto), cached until a minute before expiry. */
export async function indexingAccessToken(
  sa: ServiceAccount,
  fetchFn: typeof fetch = fetch,
  now: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  if (cached && cached.email === sa.client_email && cached.exp - 60 > now) {
    return cached.value;
  }
  const tokenUri = sa.token_uri ?? "https://oauth2.googleapis.com/token";
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: GOOGLE_INDEXING_SCOPE,
    aud: tokenUri,
    iat: now,
    exp: now + 3600,
  }));
  const signingInput = `${header}.${claims}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToPkcs8(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      key,
      new TextEncoder().encode(signingInput),
    ),
  );
  const res = await fetchFn(tokenUri, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${signingInput}.${b64url(sig)}`,
    }),
  });
  if (!res.ok) throw new Error(`oauth ${res.status}`);
  const data = await res.json();
  cached = {
    email: sa.client_email,
    value: String(data.access_token),
    exp: now + (Number(data.expires_in) || 3600),
  };
  return cached.value;
}

export type IndexingType = "URL_UPDATED" | "URL_DELETED";

/**
 * Notifies Google of each URL. Returns the HTTP status per URL (200 means
 * accepted; 403 usually means the service account is not an Owner in Search
 * Console; 429 means the day's quota is spent), "skipped" when unconfigured,
 * or "error" when the token could not be minted. Never throws: like IndexNow,
 * this is a hint, and nothing that calls it should fail because of it.
 */
export async function notifyGoogle(
  urls: string[],
  type: IndexingType,
  sa: ServiceAccount | null,
  fetchFn: typeof fetch = fetch,
): Promise<Record<string, number | null> | "skipped" | "error"> {
  if (!sa || urls.length === 0) return "skipped";
  let token: string;
  try {
    token = await indexingAccessToken(sa, fetchFn);
  } catch (e) {
    console.error("google-indexing: token", e instanceof Error ? e.message : e);
    return "error";
  }
  const out: Record<string, number | null> = {};
  for (const url of urls) {
    try {
      const res = await fetchFn(GOOGLE_INDEXING_ENDPOINT, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ url, type }),
      });
      out[url] = res.status;
      // Spent quota: the rest of this batch would get the same answer.
      if (res.status === 429) break;
    } catch {
      out[url] = null;
    }
  }
  return out;
}

/** Test seam: forget the cached token. */
export function _resetIndexingTokenCache() {
  cached = null;
}
