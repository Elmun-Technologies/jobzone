import { REGULAR_PAY_FILTER } from "@/lib/job-pay";
import "server-only";

import type { createPublicClient } from "@/lib/supabase/server";

/**
 * Counts over the open feed, computed in Postgres (0099).
 *
 * These used to be tallied in Node from downloaded rows. PostgREST caps a
 * response at `db-max-rows` (1000 on Supabase by default) whatever `.limit()`
 * asks for, so every number past the first thousand open vacancies was wrong.
 *
 * Each helper falls back to the old row tally if its RPC is missing, so a
 * deploy that lands before `supabase db push` degrades to the old (capped)
 * numbers instead of to empty pages.
 */

type Client = ReturnType<typeof createPublicClient>;

const LEGACY_ROWS = 20000;

/** Open vacancies per category name, optionally limited to some places. */
export async function categoryTally(
  supabase: Client,
  places?: string[],
  daily = false,
): Promise<Map<string, number>> {
  const tally = new Map<string, number>();
  const { data, error } = await supabase.rpc(
    daily ? "daily_category_counts" : "feed_category_counts",
    {
      p_places: places && places.length > 0 ? places : null,
    },
  );
  if (!error) {
    for (const row of (data ?? []) as {
      category_name: string | null;
      open_jobs: number | string;
    }[]) {
      if (row.category_name)
        tally.set(row.category_name, Number(row.open_jobs) || 0);
    }
    return tally;
  }
  console.warn("feed_category_counts unavailable, tallying rows", error);
  let req = supabase
    .from("job_feed")
    .select("category_name")
    .eq("status", "open");
  req = daily ? req.eq("salary_period", "day") : req.or(REGULAR_PAY_FILTER);
  if (places && places.length > 0) {
    const list = places.map((v) => `"${v.replace(/"/g, "")}"`).join(",");
    req = req.or(`region.in.(${list}),district.in.(${list}),city.in.(${list})`);
  }
  const { data: rows, error: rowsErr } = await req.limit(LEGACY_ROWS);
  if (rowsErr) throw rowsErr;
  for (const row of rows ?? []) {
    const name = (row as { category_name: string | null }).category_name;
    if (name) tally.set(name, (tally.get(name) ?? 0) + 1);
  }
  return tally;
}

export interface FeedStats {
  openJobs: number;
  hiringCompanies: number;
  activeRegions: number;
}

/** Open vacancies, distinct hiring companies and active regions. */
export async function feedStats(supabase: Client): Promise<FeedStats> {
  const { data, error } = await supabase.rpc("feed_marketplace_stats");
  if (!error) {
    const row = (Array.isArray(data) ? data[0] : data) as
      | {
          open_jobs: number | string;
          hiring_companies: number | string;
          active_regions: number | string;
        }
      | undefined;
    return {
      openJobs: Number(row?.open_jobs) || 0,
      hiringCompanies: Number(row?.hiring_companies) || 0,
      activeRegions: Number(row?.active_regions) || 0,
    };
  }
  console.warn("feed_marketplace_stats unavailable, tallying rows", error);
  const { data: rows, error: rowsErr } = await supabase
    .from("job_feed")
    .select("company_id, region, city")
    .eq("status", "open")
    .limit(LEGACY_ROWS);
  if (rowsErr) throw rowsErr;
  const companies = new Set<string>();
  const regions = new Set<string>();
  for (const row of rows ?? []) {
    const r = row as { company_id?: string; region?: string; city?: string };
    if (r.company_id) companies.add(r.company_id);
    const place = r.region ?? r.city;
    if (place) regions.add(place.toLowerCase().trim());
  }
  return {
    openJobs: rows?.length ?? 0,
    hiringCompanies: companies.size,
    activeRegions: regions.size,
  };
}

/** Cities with open vacancies (busiest first, at most `limit`). */
export async function openCities(
  supabase: Client,
  limit: number,
): Promise<string[]> {
  const { data, error } = await supabase.rpc("feed_city_counts", {
    p_limit: limit,
  });
  if (!error) {
    return ((data ?? []) as { city: string | null }[])
      .map((r) => (r.city ?? "").trim())
      .filter(Boolean);
  }
  console.warn("feed_city_counts unavailable, scanning rows", error);
  const { data: rows, error: rowsErr } = await supabase
    .from("job_feed")
    .select("city")
    .eq("status", "open")
    .or(REGULAR_PAY_FILTER)
    .not("city", "is", null)
    .limit(LEGACY_ROWS);
  if (rowsErr) throw rowsErr;
  const set = new Set<string>();
  for (const row of rows ?? []) {
    const c = (row as { city: unknown }).city;
    if (typeof c === "string" && c.trim()) set.add(c.trim());
  }
  return [...set].slice(0, limit);
}
