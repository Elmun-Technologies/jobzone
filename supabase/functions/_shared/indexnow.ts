// IndexNow: tell Yandex, Bing and the other participating engines that a page
// changed, instead of waiting for their crawlers. One POST to the shared
// endpoint reaches every engine (https://www.indexnow.org/documentation).
//
// Ownership is proven by a key file on the site itself: the web app serves
// INDEXNOW_KEY at /indexnow-key.txt (webapp/src/app/indexnow-key.txt), and
// every submission names that file as its keyLocation. The same key must be
// set on both sides (Supabase function secret and the Vercel env), or the
// engines reject the submission with 403.
//
// Google does not take part in IndexNow; it reads the sitemap.

/** The key format IndexNow accepts: 8–128 of a–z, A–Z, 0–9 and "-". */
export const INDEXNOW_KEY_RE = /^[A-Za-z0-9-]{8,128}$/;

/** Where the web app serves the key (same path as the web route). */
export const INDEXNOW_KEY_PATH = "/indexnow-key.txt";

export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

/** The web app's locales; every public page exists once per locale. */
export const SITE_LOCALES = ["uz", "ru", "en"] as const;

export type IndexNowPayload = {
  host: string;
  key: string;
  keyLocation: string;
  urlList: string[];
};

/**
 * The submission body for [paths] (e.g. `/jobs/<id>`) on [siteUrl], one URL
 * per locale. Null when the key is missing or malformed, the site URL is not
 * an https origin, or there is nothing to submit — the caller then skips the
 * ping rather than send something the engines would reject.
 */
export function indexNowPayload(
  siteUrl: string | null | undefined,
  key: string | null | undefined,
  paths: string[],
): IndexNowPayload | null {
  const k = (key ?? "").trim();
  if (!INDEXNOW_KEY_RE.test(k)) return null;
  let origin: URL;
  try {
    origin = new URL((siteUrl ?? "").trim());
  } catch {
    return null;
  }
  if (origin.protocol !== "https:") return null;
  const base = origin.origin;
  const urlList: string[] = [];
  for (const raw of paths) {
    const path = raw.startsWith("/") ? raw : `/${raw}`;
    for (const loc of SITE_LOCALES) {
      const url = `${base}/${loc}${path}`;
      if (!urlList.includes(url)) urlList.push(url);
    }
  }
  if (urlList.length === 0) return null;
  return {
    host: origin.host,
    key: k,
    keyLocation: `${base}${INDEXNOW_KEY_PATH}`,
    urlList,
  };
}

/**
 * Submits [payload]. Returns the HTTP status (200/202 mean accepted), or null
 * when the request itself failed. Never throws: a ping is a hint to the
 * engines, and nothing that calls it should fail because of it.
 */
export async function submitIndexNow(
  payload: IndexNowPayload,
  fetchFn: typeof fetch = fetch,
): Promise<number | null> {
  try {
    const res = await fetchFn(INDEXNOW_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
    });
    return res.status;
  } catch {
    return null;
  }
}
