// The site's public integration values — the analytics counters, the search
// engines' verification codes and the browser-side Yandex Maps key. They are
// entered in the admin panel (Integratsiyalar, migration 0127) and read on the
// server by `getSiteIntegrations()` (lib/site-integrations.ts); the old
// NEXT_PUBLIC_* env vars stay as a fallback.
//
// Pure and client-safe: the format rules here are shared by the admin page,
// the server reader and the client provider. Every value is checked before it
// is used because it is written into HTML and inline scripts — a value that
// breaks its rule is treated as missing.

/** The public integrations, by their catalog name (integration_catalog()). */
export const PUBLIC_INTEGRATION_NAMES = [
  "yandex_maps_key",
  "yandex_metrika_id",
  "google_analytics_id",
  "meta_pixel_id",
  "google_site_verification",
  "yandex_verification",
  "bing_verification",
] as const;

export type PublicIntegrationName = (typeof PUBLIC_INTEGRATION_NAMES)[number];

/**
 * The format of each public value — the same rules as
 * integration_value_problem() in 0127. Only digits, letters, '-' and '_'.
 */
export const PUBLIC_VALUE_RULES: Record<PublicIntegrationName, RegExp> = {
  yandex_maps_key: /^[A-Za-z0-9-]{20,64}$/,
  yandex_metrika_id: /^\d{5,12}$/,
  google_analytics_id: /^G-[A-Z0-9]{4,20}$/,
  meta_pixel_id: /^\d{10,20}$/,
  google_site_verification: /^[A-Za-z0-9_-]{6,128}$/,
  yandex_verification: /^[A-Za-z0-9_-]{6,128}$/,
  bing_verification: /^[A-Za-z0-9_-]{6,128}$/,
};

export function isPublicIntegrationName(
  v: unknown,
): v is PublicIntegrationName {
  return (PUBLIC_INTEGRATION_NAMES as readonly string[]).includes(String(v));
}

/** The trimmed value when it fits its rule, else null. */
export function validPublicValue(
  name: PublicIntegrationName,
  value: unknown,
): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return PUBLIC_VALUE_RULES[name].test(v) ? v : null;
}

export interface SiteConfig {
  yandexMapsKey: string | null;
  metrikaId: string | null;
  gaId: string | null;
  metaPixelId: string | null;
  googleVerification: string | null;
  yandexVerification: string | null;
  bingVerification: string | null;
}

/** Which SiteConfig field each public integration fills. */
export const SITE_CONFIG_FIELD: Record<
  PublicIntegrationName,
  keyof SiteConfig
> = {
  yandex_maps_key: "yandexMapsKey",
  yandex_metrika_id: "metrikaId",
  google_analytics_id: "gaId",
  meta_pixel_id: "metaPixelId",
  google_site_verification: "googleVerification",
  yandex_verification: "yandexVerification",
  bing_verification: "bingVerification",
};

export const EMPTY_SITE_CONFIG: SiteConfig = {
  yandexMapsKey: null,
  metrikaId: null,
  gaId: null,
  metaPixelId: null,
  googleVerification: null,
  yandexVerification: null,
  bingVerification: null,
};

/**
 * The values in use, field by field: the panel's when it is saved and valid,
 * else the environment's when valid, else none. `panel` is the answer of
 * public_integrations() ({name: value}), or null when it could not be read.
 */
export function siteConfigFrom(
  panel: unknown,
  env: Partial<Record<PublicIntegrationName, string | undefined>>,
): SiteConfig {
  const saved =
    panel && typeof panel === "object" && !Array.isArray(panel)
      ? (panel as Record<string, unknown>)
      : {};
  const out: SiteConfig = { ...EMPTY_SITE_CONFIG };
  for (const name of PUBLIC_INTEGRATION_NAMES) {
    out[SITE_CONFIG_FIELD[name]] =
      validPublicValue(name, saved[name]) ?? validPublicValue(name, env[name]);
  }
  return out;
}

/** The cache tag of the public values (fetch in site-integrations.ts). */
export const SITE_INTEGRATIONS_TAG = "site-integrations";
