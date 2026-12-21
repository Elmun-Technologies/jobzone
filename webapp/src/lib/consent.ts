export const CONSENT_COOKIE = "yolla_consent";
export type ConsentValue = "granted" | "denied";
export const CONSENT_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export function parseConsent(
  raw: string | undefined | null,
): ConsentValue | null {
  if (raw === "granted" || raw === "denied") return raw;
  return null;
}

const changed = "yolla:consent";
// A blocked cookie jar can still remember a refusal for this document.
// Never keep a grant in memory or infer it from another storage mechanism.
let localChoice: "denied" | null | undefined;

/** Never infer opt-in from localStorage or an ambiguous cookie. */
export function readConsent(): ConsentValue | null {
  if (localChoice !== undefined) return localChoice;
  if (typeof document === "undefined") return null;
  try {
    const prefix = CONSENT_COOKIE + "=";
    const rows = document.cookie
      .split(/;\s*/)
      .filter((v) => v.startsWith(prefix));
    return rows.length === 1
      ? parseConsent(rows[0].slice(prefix.length))
      : null;
  } catch {
    return null;
  }
}

export function analyticsAllowed(): boolean {
  return (
    readConsent() === "granted" &&
    navigator.doNotTrack !== "1" &&
    !(navigator as Navigator & { globalPrivacyControl?: boolean })
      .globalPrivacyControl
  );
}

// Remove first-party identifiers left by older full-page SDKs. The current
// analytics frame cannot access site storage. Never clear auth or site prefs.
function clearOldTrackers() {
  const tracker =
    /^(?:_ga(?:_|$)|_gid$|_gat(?:_|$)|_fb[pc]$|_ym_|ph_.+_posthog|__ph_opt_in_out_)/;
  try {
    for (const pair of document.cookie.split(/;\s*/)) {
      const key = pair.split("=")[0];
      if (!tracker.test(key)) continue;
      const expire = key + "=; Path=/; Max-Age=0; SameSite=Lax";
      document.cookie = expire;
      const parts = location.hostname.split(".");
      for (let i = 0; i < parts.length - 1; i++)
        document.cookie = expire + "; Domain=" + parts.slice(i).join(".");
    }
  } catch {
    /* Restricted cookie jar. */
  }
  for (const store of ["localStorage", "sessionStorage"] as const) {
    try {
      for (const key of Object.keys(window[store]))
        if (tracker.test(key)) window[store].removeItem(key);
    } catch {
      /* Restricted storage. */
    }
  }
}

export function saveConsent(value: ConsentValue | null) {
  localChoice = undefined;
  try {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${CONSENT_COOKIE}=${value ?? ""}; Path=/; Max-Age=${value ? CONSENT_MAX_AGE_SECONDS : 0}; SameSite=Lax${secure}`;
    // A failed withdrawal must stop collection in this tab even if an old
    // grant could not be removed.
    if (readConsent() !== value) localChoice = value === null ? null : "denied";
  } catch {
    localChoice = value === null ? null : "denied";
  }
  if (value !== "granted") clearOldTrackers();
  window.dispatchEvent(new Event(changed));
  try {
    // A transient signal for browsers without CookieStore. Do not retain a
    // second copy of the choice beyond the cookie's expiry.
    localStorage.setItem(CONSENT_COOKIE, value ?? "");
    localStorage.removeItem(CONSENT_COOKIE);
  } catch {
    /* Focus and page restoration also re-check the cookie. */
  }
}

export function subscribeConsent(check: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === CONSENT_COOKIE || event.key === null) check();
  }
  window.addEventListener(changed, check);
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", check);
  window.addEventListener("pageshow", check);
  document.addEventListener("visibilitychange", check);
  window.cookieStore?.addEventListener("change", check);
  return () => {
    window.removeEventListener(changed, check);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", check);
    window.removeEventListener("pageshow", check);
    document.removeEventListener("visibilitychange", check);
    window.cookieStore?.removeEventListener("change", check);
  };
}
