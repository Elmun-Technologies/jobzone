import { REGULAR_PAY_FILTER } from "@/lib/job-pay";
import "server-only";

import { unstable_cache } from "next/cache";

import { slugify } from "@/lib/slug";
import { createPublicClient } from "@/lib/supabase/server";
import { regionMatchValues, UZ_REGION_NAMES } from "@/lib/uz-districts";

import { categoryTally, feedStats } from "./feed-aggregates";
import { toJob } from "./mappers";
import { hasSupabase } from "./supabase-env";
import type { Job } from "./types";

/**
 * Region landing pages: "all the work in this viloyat", which is how people
 * actually search ("Andijonda ish", "работа в Фергане") and the one shape of
 * long-tail page the local job sites all have and we did not.
 *
 * Everything here reads the anon/public client through `unstable_cache`, not
 * the request-scoped one: these pages are identical for every visitor, are the
 * pages search engines hit hardest, and each was otherwise a fan-out of live
 * Supabase round-trips on a cold serverless function.
 */

// Same 5-minute window (and the same "jobs" tag) as the category counts, so a
// publish or a close flushes the region pages in the same breath.
const REVALIDATE = 300;

export interface RegionCategoryCount {
  slug: string;
  name: string;
  count: number;
}

export interface RegionSnapshot {
  /** Canonical viloyat name, as stored on `jobs.region`. */
  region: string;
  /** Open vacancies anywhere in the region. */
  total: number;
  /** Per-category tallies inside the region, busiest first, zeroes dropped. */
  categories: RegionCategoryCount[];
}

/** PostgREST `in.(…)` list — values are quoted, embedded quotes dropped. */
function inList(values: string[]): string {
  return values.map((v) => `"${v.replace(/"/g, "")}"`).join(",");
}

/** `region`, `district` or a typed `city` naming the place — see regionMatchValues. */
function regionFilter(region: string): string {
  const list = inList(regionMatchValues(region));
  return `region.in.(${list}),district.in.(${list}),city.in.(${list})`;
}

const _getRegionSnapshot = unstable_cache(
  async (region: string): Promise<RegionSnapshot> => {
    const supabase = createPublicClient();
    const [tally, { count, error }, { data: cats, error: catErr }] =
      await Promise.all([
        // Per-trade counts grouped in Postgres (0099). This was a row tally
        // capped at PostgREST's max-rows (1000), so a busy region's numbers
        // stopped growing at a thousand.
        categoryTally(supabase, regionMatchValues(region)),
        // The total is an exact HEAD count, which no row cap touches. It
        // still includes vacancies without a category, as before.
        supabase
          .from("job_feed")
          .select("id", { count: "exact", head: true })
          .eq("status", "open")
          .or(REGULAR_PAY_FILTER)
          .or(regionFilter(region)),
        supabase
          .from("job_categories")
          .select("slug, name")
          .eq("is_active", true),
      ]);
    if (error) throw error;
    if (catErr) throw catErr;

    const categories = ((cats ?? []) as { slug: string; name: string }[])
      .map((c) => ({
        slug: c.slug,
        name: c.name,
        count: tally.get(c.name) ?? 0,
      }))
      .filter((c) => c.count > 0)
      .sort((a, b) => b.count - a.count);

    return { region, total: count ?? 0, categories };
  },
  ["region-snapshot"],
  { tags: ["jobs", "categories"], revalidate: REVALIDATE },
);

const _getRegionJobs = unstable_cache(
  async (region: string, limit: number): Promise<Job[]> => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("job_feed")
      .select("*")
      .eq("status", "open")
      .or(REGULAR_PAY_FILTER)
      .or(regionFilter(region))
      .order("boost_active", { ascending: false })
      .order("posted_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []).map(toJob);
  },
  ["region-jobs"],
  { tags: ["jobs"], revalidate: REVALIDATE },
);

/** Totals + per-category counts for a region's landing page. */
export async function getRegionSnapshot(
  region: string,
): Promise<RegionSnapshot> {
  const empty: RegionSnapshot = { region, total: 0, categories: [] };
  if (!hasSupabase()) return empty;
  try {
    return await _getRegionSnapshot(region);
  } catch (e) {
    console.error("getRegionSnapshot failed", e);
    return empty;
  }
}

/** The newest open vacancies in a region (boosted first). */
export async function getRegionJobs(
  region: string,
  limit = 24,
): Promise<Job[]> {
  if (!hasSupabase()) return [];
  try {
    return await _getRegionJobs(region, limit);
  } catch (e) {
    console.error("getRegionJobs failed", e);
    return [];
  }
}

/** The canonical viloyat name a `/hudud/…` or `/ish/…/…` URL segment names. */
export function regionBySlug(slug: string): string | null {
  return UZ_REGION_NAMES.find((r) => slugify(r) === slug) ?? null;
}

// One trade inside one region: the page each trade card on a region page
// links to (/ish/[category]/[region]). Same place filter as the region page,
// so the card's count and the list it opens agree.
const _getRegionCategoryJobs = unstable_cache(
  async (region: string, category: string, limit: number): Promise<Job[]> => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("job_feed")
      .select("*")
      .eq("status", "open")
      .or(REGULAR_PAY_FILTER)
      .eq("category_name", category)
      .or(regionFilter(region))
      .order("boost_active", { ascending: false })
      .order("posted_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []).map(toJob);
  },
  ["region-category-jobs"],
  { tags: ["jobs"], revalidate: REVALIDATE },
);

const _getRegionCategoryCount = unstable_cache(
  async (region: string, category: string): Promise<number> => {
    const supabase = createPublicClient();
    const { count, error } = await supabase
      .from("job_feed")
      .select("id", { count: "exact", head: true })
      .eq("status", "open")
      .or(REGULAR_PAY_FILTER)
      .eq("category_name", category)
      .or(regionFilter(region));
    if (error) throw error;
    return count ?? 0;
  },
  ["region-category-count"],
  { tags: ["jobs"], revalidate: REVALIDATE },
);

/** The newest open vacancies of one trade anywhere in a region. */
export async function getRegionCategoryJobs(
  region: string,
  category: string,
  limit = 24,
): Promise<Job[]> {
  if (!hasSupabase()) return [];
  try {
    return await _getRegionCategoryJobs(region, category, limit);
  } catch (e) {
    console.error("getRegionCategoryJobs failed", e);
    return [];
  }
}

/** How many open vacancies one trade has anywhere in a region. */
export async function getRegionCategoryCount(
  region: string,
  category: string,
): Promise<number> {
  if (!hasSupabase()) return 0;
  try {
    return await _getRegionCategoryCount(region, category);
  } catch (e) {
    console.error("getRegionCategoryCount failed", e);
    return 0;
  }
}

/** Region names for the footer and the sitemap, in display order. */
export function regionNames(): string[] {
  return UZ_REGION_NAMES;
}

export interface MarketplaceStats {
  /** Open vacancies across the country. */
  openJobs: number;
  /** Companies with at least one open vacancy — employers actually hiring. */
  hiringCompanies: number;
  /** Regions with at least one open vacancy. */
  activeRegions: number;
}

const _getMarketplaceStats = unstable_cache(
  async (): Promise<MarketplaceStats> => {
    // Counted in Postgres (0099). The employer page shows these as its only
    // "proof" figures, so they must be the real feed — the old row tally
    // stopped at PostgREST's 1000-row cap.
    return feedStats(createPublicClient());
  },
  ["marketplace-stats"],
  { tags: ["jobs"], revalidate: REVALIDATE },
);

/** Live totals for the employer page's proof figures. */
export async function getMarketplaceStats(): Promise<MarketplaceStats> {
  const empty: MarketplaceStats = {
    openJobs: 0,
    hiringCompanies: 0,
    activeRegions: 0,
  };
  if (!hasSupabase()) return empty;
  try {
    return await _getMarketplaceStats();
  } catch (e) {
    console.error("getMarketplaceStats failed", e);
    return empty;
  }
}
