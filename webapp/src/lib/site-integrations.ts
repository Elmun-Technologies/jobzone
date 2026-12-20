import "server-only";

import { cache } from "react";

import { hasSupabase } from "@/lib/data/supabase-env";
import {
  type PublicIntegrationName,
  SITE_INTEGRATIONS_TAG,
  type SiteConfig,
  siteConfigFrom,
} from "@/lib/site-config";

// The old build-time env vars, read statically so Next inlines them as
// before. Each is only a fallback now: a value saved in the admin panel wins.
const ENV_FALLBACK: Record<PublicIntegrationName, string | undefined> = {
  yandex_maps_key: process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY,
  yandex_metrika_id: process.env.NEXT_PUBLIC_YANDEX_METRICA_ID,
  google_analytics_id: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
  meta_pixel_id: process.env.NEXT_PUBLIC_META_PIXEL_ID,
  google_site_verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
  yandex_verification: process.env.NEXT_PUBLIC_YANDEX_VERIFICATION,
  bing_verification: process.env.NEXT_PUBLIC_BING_VERIFICATION,
};

/** Whether the env fallback holds a value for this public integration. */
export function publicEnvFallbackSet(name: PublicIntegrationName): boolean {
  return !!ENV_FALLBACK[name]?.trim();
}

/**
 * How long a read is kept. A save in the panel expires it at once
 * (`updateTag(SITE_INTEGRATIONS_TAG)` in the admin action); this is only the
 * upper bound for a change made some other way. Kept at the public pages' own
 * ISR interval (300 s) so reading it from the root layout does not make any
 * page regenerate more often than it already does.
 */
export const SITE_INTEGRATIONS_REVALIDATE = 300;

/**
 * The saved public values (public_integrations(), 0127), or null when the
 * backend is not configured or does not answer. Cached in Next's data cache,
 * so the root layout stays static / ISR — never per request.
 */
export async function fetchPublicIntegrations(): Promise<unknown> {
  if (!hasSupabase()) return null;
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  try {
    // A stable function: PostgREST serves it on GET, which Next caches.
    const res = await fetch(`${url}/rest/v1/rpc/public_integrations`, {
      headers: { apikey: anon, Authorization: `Bearer ${anon}` },
      next: {
        revalidate: SITE_INTEGRATIONS_REVALIDATE,
        tags: [SITE_INTEGRATIONS_TAG],
      },
      // A build or a page render must never hang on it.
      signal: AbortSignal.timeout(3_000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * The public integration values the pages use (analytics ids, verification
 * codes, the Maps key): the admin panel's, else the env fallback, each
 * checked against its format. Memoised per render, so the layout and its
 * metadata ask once.
 */
export const getSiteIntegrations = cache(async (): Promise<SiteConfig> => {
  return siteConfigFrom(await fetchPublicIntegrations(), ENV_FALLBACK);
});
