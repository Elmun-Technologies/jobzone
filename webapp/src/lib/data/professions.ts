import "server-only";

import { unstable_cache } from "next/cache";

import { PROFESSIONS_SEO, professionMatches } from "@/lib/professions-seo";
import { createPublicClient } from "@/lib/supabase/server";

import { readAllPages } from "./read-all-pages";
import { hasSupabase } from "./supabase-env";

/** Open vacancies of one profession: in all, and per region (jobs.region). */
export interface ProfessionTally {
  total: number;
  regions: Record<string, number>;
}

/**
 * Every profession's open-vacancy count, in all and per region, from one
 * paged read of the search feed's folded `search_text`. The sitemap, the
 * region pages and the trade landings all need these counts for 31
 * professions × 14 regions: one read here replaces ~450 count queries.
 * Work paid by the day is left out, as on every landing.
 *
 * Cached for five minutes and flushed with the "jobs" tag; only the
 * counts are kept, not the rows.
 */
const _getProfessionTallies = unstable_cache(
  async (): Promise<Record<string, ProfessionTally>> => {
    const supabase = createPublicClient();
    const rows = await readAllPages((from, to) =>
      supabase
        .from("job_search_feed")
        .select("id, region, salary_period, search_text")
        .eq("status", "open")
        .order("id")
        .range(from, to),
    );
    const out: Record<string, ProfessionTally> = {};
    for (const p of PROFESSIONS_SEO) out[p.slug] = { total: 0, regions: {} };
    for (const r of rows as Record<string, unknown>[]) {
      if (r.salary_period === "day") continue;
      const text = typeof r.search_text === "string" ? r.search_text : "";
      if (!text) continue;
      const region = typeof r.region === "string" ? r.region : null;
      for (const p of PROFESSIONS_SEO) {
        if (!professionMatches(p, text)) continue;
        const t = out[p.slug];
        t.total += 1;
        if (region) t.regions[region] = (t.regions[region] ?? 0) + 1;
      }
    }
    return out;
  },
  ["profession-tallies"],
  { tags: ["jobs"], revalidate: 300 },
);

export async function getProfessionTallies(): Promise<
  Record<string, ProfessionTally>
> {
  if (!hasSupabase()) return {};
  try {
    return await _getProfessionTallies();
  } catch (e) {
    console.error("getProfessionTallies failed", e);
    return {};
  }
}
