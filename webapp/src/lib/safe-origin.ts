const SAFE_HOST_RE = /^[a-z0-9.-]+(?::\d{1,5})?$/i;

interface HeaderReader {
  get(name: string): string | null;
}

/**
 * Resolves a safe HTTP(S) origin for gateway `return_url` links without
 * trusting attacker-injected path/scheme/credential fragments in `Host` or
 * `X-Forwarded-Proto`. When `NEXT_PUBLIC_SITE_URL` is configured, its origin
 * wins deterministically.
 */
export function resolveSafeOrigin(
  h: HeaderReader,
  fallback = "https://yollla.uz",
): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {
      // Fall through to validated request headers.
    }
  }

  const protoRaw = (h.get("x-forwarded-proto") ?? "")
    .split(",")[0]
    ?.trim()
    .toLowerCase();
  const proto = protoRaw === "http" ? "http" : "https";

  const hostRaw = (h.get("x-forwarded-host") ?? h.get("host") ?? "")
    .split(",")[0]
    ?.trim();

  if (hostRaw && SAFE_HOST_RE.test(hostRaw)) {
    try {
      const parsed = new URL(`${proto}://${hostRaw}`);
      if (parsed.host.toLowerCase() === hostRaw.toLowerCase()) {
        return parsed.origin;
      }
    } catch {
      // Fall through to default origin.
    }
  }

  return fallback;
}

export function normalizeAppLocale(raw: string | null | undefined): "uz" | "ru" | "en" {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "ru" || v === "en") return v;
  return "uz";
}
