import { REGULAR_PAY_FILTER } from "@/lib/job-pay";
import "server-only";
import type { MapQuery } from "@/lib/map-query";

import { unstable_cache } from "next/cache";
import { cache } from "react";

import { cityNames } from "@/lib/city-names";
import {
  landingPlaces,
  placesOfCategory,
  type LandingPlace,
} from "@/lib/landing-places";
import { applyCommute, commuteBox, kmTo } from "@/lib/commute";
import type { LocalArea } from "@/lib/local-area";
import { canPreferLocal, localJobArgs } from "@/lib/local-job-feed";
import {
  ilikeSearchTerm,
  jobSearchPattern,
  jobSearchWords,
} from "@/lib/search-term";
import { toPayEstimate } from "@/lib/pay-estimate";
import { createClient, createPublicClient } from "@/lib/supabase/server";

import { JOB_CARD_COLUMNS } from "./job-card-columns";
import { openCities } from "./feed-aggregates";
import { toJob } from "./mappers";
import { readAllPages } from "./read-all-pages";
import { hasSupabase } from "./supabase-env";
import type { Job, JobQuery } from "./types";

const COLUMNS = "*";

/** Adds the market's usual pay to the vacancies that state none. Best effort:
 * without the answer the list simply says "negotiable", as before. */
async function withPayEstimates(
  db: Pick<ReturnType<typeof createPublicClient>, "rpc">,
  jobs: Job[],
): Promise<Job[]> {
  const ids = jobs
    .filter(
      (j) =>
        j.salaryMin == null &&
        j.salaryMax == null &&
        j.status === "open" &&
        (!j.salaryPeriod || j.salaryPeriod === "month"),
    )
    .map((j) => j.id)
    .slice(0, 60);
  if (!ids.length) return jobs;
  try {
    const { data, error } = await db.rpc("job_pay_estimates", { p_ids: ids });
    if (error || !Array.isArray(data)) return jobs;
    const found = new Map(
      (data as Record<string, unknown>[]).map((r) => [
        String(r.job_id),
        toPayEstimate(r),
      ]),
    );
    return jobs.map((j) =>
      found.has(j.id) ? { ...j, payEstimate: found.get(j.id) } : j,
    );
  } catch {
    return jobs;
  }
}

/** Rows a radius / nearest read takes before the exact cut. */
const DISTANCE_POOL = 200;
const DAY_MS = 86_400_000;

// 0130 extends job_feed only for keyword reads. The original projection
// remains the default for landing pages, browsing and all other reads.
function feedFor(query: JobQuery) {
  return query.q?.trim() ? "job_search_feed" : "job_feed";
}

/**
 * The signed-in caller's dismissed job ids ("archived" / "not interested" —
 * see 0052), or [] for a guest. Used to exclude them from the open-jobs feed
 * everywhere it's read (mirrors bookmarks' own separate-lookup pattern) —
 * dismissal only affects browsing, not a direct link or Bookmarks (a job
 * stays saved there even if later dismissed from the feed).
 */
async function dismissedJobIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<string[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const { data } = await supabase
    .from("dismissed_jobs")
    .select("job_id")
    .eq("profile_id", user.id);
  return (data ?? []).map((r) => String((r as { job_id: unknown }).job_id));
}

// The `posted_at` cutoff for a "posted within N days" filter, or null.
function postedCutoff(query: JobQuery): string | null {
  if (query.postedWithin == null || query.postedWithin <= 0) return null;
  return new Date(Date.now() - query.postedWithin * DAY_MS).toISOString();
}

/**
 * The filter chain shared by every read of the open-job feed — the browse
 * feed, its count, and the cached public variants below. One function so the
 * count can never disagree with the list it counts.
 */
// The narrow slice of the PostgREST builder these filters need. Every method
// on it returns the builder itself, so the chain is type-preserving — stated
// structurally here because resolving the real generic through the builder's
// own recursive types makes tsc give up ("excessively deep").
interface JobFilterable {
  order(
    column: string,
    options: { ascending: boolean; nullsFirst?: boolean },
  ): JobFilterable;
  or(filter: string): JobFilterable;
  in(key: string, v: string[]): JobFilterable;
  overlaps(key: string, v: string[]): JobFilterable;
  like(column: string, value: string): JobFilterable;
  eq(column: string, value: unknown): JobFilterable;
  gte(column: string, value: unknown): JobFilterable;
  lte(column: string, value: unknown): JobFilterable;
}

function applyJobFilters<T>(req: T, query: JobQuery): T {
  let r = req as JobFilterable;
  r =
    query.daily === true
      ? r.eq("salary_period", "day")
      : r.or(REGULAR_PAY_FILTER);
  // Repeated .like() filters are ANDed before ordering, paging and exact
  // counts. A token may match any one of title, company and category.
  if (query.q) {
    for (const word of jobSearchWords(query.q)) {
      r = r.like("search_text", jobSearchPattern(word));
    }
  }
  if (query.city) r = r.in("city", cityNames(query.city));
  if (query.cities) r = r.in("city", query.cities);
  if (query.region) r = r.eq("region", query.region);
  if (query.category) r = r.eq("category_name", query.category);
  if (query.jobType) r = r.eq("job_type", query.jobType);
  if (query.workingModel) r = r.eq("working_model", query.workingModel);
  if (query.experienceLevel)
    r = r.eq("experience_level", query.experienceLevel);
  if (query.salaryMin != null) {
    r = r
      .eq("currency", query.currency ?? "UZS")
      .or(
        `salary_max.gte.${query.salaryMin},salary_min.gte.${query.salaryMin}`,
      );
  }
  if (query.salaryMax)
    r = r
      .eq("currency", query.currency ?? "UZS")
      .or(
        `salary_min.lte.${Number(query.salaryMax)},salary_max.lte.${Number(query.salaryMax)}`,
      );
  const lists = query.savedLists;
  if (lists) {
    const columns = {
      jobTypes: "job_type",
      experienceLevels: "experience_level",
      workingModels: "working_model",
      schedulePatterns: "schedule_pattern",
      formalizations: "formalization",
      salaryPeriods: "salary_period",
    };
    for (const [key, col] of Object.entries(columns)) {
      const v = lists[key as keyof typeof columns];
      if (v?.length && !(query.daily && key === "salaryPeriods"))
        r = r.in(col, v);
    }
    if (lists.driverLicenses?.length)
      r = r.overlaps("driver_licenses", lists.driverLicenses);
    const words = lists.titles?.map(ilikeSearchTerm).filter(Boolean);
    if (words?.length)
      r = r.or(words.map((word) => "title.ilike.%" + word + "%").join(","));
  }
  const cutoff = postedCutoff(query);
  if (cutoff) r = r.gte("posted_at", cutoff);
  // Blue-collar facets — the columns every posting form (web + mobile)
  // already fills; mirrors the mobile SearchRepository filter chain.
  if (query.schedule) r = r.eq("schedule_pattern", query.schedule);
  if (query.nightShift) r = r.eq("night_shift", true);
  if (query.womenFriendly) r = r.eq("women_friendly", true);
  if (query.disabilityFriendly) r = r.eq("disability_friendly", true);
  if (query.formal) r = r.eq("formalization", "employment_contract");
  if (query.verified) r = r.eq("company_is_verified", true);
  if (query.salaryShown)
    r = r.or("salary_min.not.is.null,salary_max.not.is.null");
  // Radius / nearest: a lat/lng box around the seeker's (coarse) home — also
  // drops pinless postings, whose distance would be a guess. The exact cut
  // and the distance order happen after the read (applyCommute).
  const box = commuteBox(query);
  if (box)
    r = r
      .gte("lat", box.minLat)
      .lte("lat", box.maxLat)
      .gte("lng", box.minLng)
      .lte("lng", box.maxLng);
  return r as T;
}

// The radius preview and its results must measure the same ordered pool,
// even if more than DISTANCE_POOL vacancies share one posting date.
function orderJobs<T>(req: T, query: JobQuery): T {
  let r = (req as JobFilterable).order("boost_active", { ascending: false });
  if (query.sort === "salaryLow")
    r = r.order("salary_min", { ascending: true, nullsFirst: false });
  else if (query.sort === "salary") {
    r = r
      .order("salary_max", { ascending: false, nullsFirst: false })
      .order("salary_min", { ascending: false, nullsFirst: false });
  } else {
    r = r.order("posted_at", { ascending: false });
  }
  // Stable ties also matter across offset pages of the national feed.
  return r.order("id", { ascending: true }) as T;
}

// During rolling deploys the schema cache may not yet have the local RPCs.
// Keep the established national feed available in that case.
function missingLocalRpc(error: { code: string } | null) {
  return error?.code === "PGRST202" || error?.code === "42883";
}

/** Request-scoped only. Area changes order, never eligibility or totals. */
async function readJobPage(
  query: JobQuery = {},
  area: LocalArea | null = null,
  exact = false,
): Promise<{ jobs: Job[]; count: number }> {
  const limit = query.limit ?? 20;
  const offset = query.offset ?? 0;

  // Online-only: without a configured backend there is nothing to show.
  const empty = { jobs: [], count: 0 };
  if (!hasSupabase()) return empty;
  const box = commuteBox(query);
  // PostgREST returns the total via Content-Range on the page request.
  // Commute results instead use the exact distance pass over one pool.
  const countOptions = exact && !box ? { count: "exact" as const } : undefined;
  async function result(
    supabase: Awaited<ReturnType<typeof createClient>>,
    rows: Record<string, unknown>[] | null,
    count: number | null,
  ) {
    const jobs = (rows ?? []).map(toJob);
    // Retain pagination behind a proxy that drops the count header.
    const total =
      exact && count == null && jobs.length === limit
        ? await getJobCount(query)
        : (count ?? jobs.length);
    return { jobs: await withPayEstimates(supabase, jobs), count: total };
  }

  try {
    const supabase = await createClient();
    const dismissed = await dismissedJobIds(supabase);
    if (area && canPreferLocal(query) && !query.sort) {
      // The RPC orders the whole country before PostgREST takes this page.
      // A client .order() would override that order.
      let local = applyJobFilters(
        supabase
          .rpc("local_job_feed", localJobArgs(area), countOptions)
          .select(JOB_CARD_COLUMNS)
          .eq("status", "open"),
        query,
      );
      if (dismissed.length)
        local = local.not("id", "in", `(${dismissed.join(",")})`);
      const { data, error, count } = await local.range(
        offset,
        offset + limit - 1,
      );
      if (!error && Array.isArray(data)) return result(supabase, data, count);
      if (error && !missingLocalRpc(error)) throw error;
    }

    let req = supabase
      .from(feedFor(query))
      .select(JOB_CARD_COLUMNS, countOptions)
      .eq("status", "open");
    req = applyJobFilters(orderJobs(req, query), query);
    if (dismissed.length > 0)
      req = req.not("id", "in", `(${dismissed.join(",")})`);

    // A distance-shaped read pages in memory: the box bounds the pool, the
    // exact radius and the distance order are applied, then the page cut.
    if (box) {
      const { data, error } = await req.range(0, DISTANCE_POOL - 1);
      if (error) throw error;
      const nearby = applyCommute((data ?? []).map(toJob), query);
      return {
        jobs: await withPayEstimates(
          supabase,
          nearby.slice(offset, offset + limit),
        ),
        count: nearby.length,
      };
    }

    req = req.range(offset, offset + limit - 1);

    const { data, error, count } = await req;
    if (error) throw error;
    return result(supabase, data, count);
  } catch (e) {
    console.error("getOpenJobs failed", e);
    return empty;
  }
}

/** First page plus exact total for the search heading and load-more control. */
export async function getJobListing(
  query: JobQuery,
  area: LocalArea | null = null,
) {
  return readJobPage(query, area, true);
}

/** Later pages do not recount the same search. */
export async function getOpenJobs(
  query: JobQuery = {},
  area: LocalArea | null = null,
): Promise<Job[]> {
  return (await readJobPage(query, area)).jobs;
}

/** Initial /explore batch. More jobs are requested explicitly in MAP_PAGE steps. */
export const MAP_JOB_CAP = 2000;
/** PostgREST's `max_rows` (supabase/config.toml): one response's ceiling. */
const MAP_PAGE = 1000;
/**
 * What a map pin, its hover card and its list card read — no descriptions
 * or other long text, so two thousand points stay a light payload.
 */
const MAP_COLUMNS = [
  "map_lat",
  "map_lng",
  "source_name",
  "id",
  "status",
  "title",
  "company_id",
  "company_name",
  "company_logo_url",
  "company_is_verified",
  "category_name",
  "job_type",
  "schedule_pattern",
  "city",
  "district",
  "region",
  "lat",
  "lng",
  "salary_min",
  "salary_max",
  "currency",
  "salary_period",
  "boost_active",
  "boost_kind",
  "posted_at",
  "require_cover_letter",
  "screening_questions",
  "source_url",
].join(",");

/**
 * The open vacancies for the /explore map, up to [cap], and how many are
 * open in all — the same feed, order and exclusions as [getOpenJobs] (open
 * only, the caller's archived ones hidden). The rows come in pages of the
 * server's `max_rows`, read in parallel; the first page carries the exact
 * total, so the map can say "2 140 vacancies, 2 000 on the map".
 */
export async function getMapJobs(
  cap: number = MAP_JOB_CAP,
  daily = false,
): Promise<{ jobs: Job[]; total: number; nextOffset?: number | null }> {
  return (await readMapJobs(0, cap, daily)) ?? { jobs: [], total: 0 };
}

/** Keep errors distinct from the last, possibly empty, page for retry. */
export async function readMapJobs(
  offset: number,
  cap = MAP_PAGE,
  daily = false,
  scope: MapQuery = {},
) {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const dismissed = await dismissedJobIds(supabase);
    const page = (from: number, withCount: boolean) => {
      let req = supabase
        .from("job_map_feed")
        .select(MAP_COLUMNS, withCount ? { count: "exact" } : undefined)
        .eq("status", "open");
      req = applyJobFilters(req, {
        daily,
        q: scope.q,
        jobType: scope.jobType,
        category: scope.category,
        schedule: scope.schedule ? "2_2" : undefined,
        salaryMin: scope.salary ? 4000000 : undefined,
      });
      if (scope.company) req = req.eq("company_id", scope.company);
      if (scope.salary) req = req.eq("salary_period", "month");
      if (scope.bounds) {
        const [south, west, north, east] = scope.bounds;
        req = req
          .gte("map_lat", south)
          .lte("map_lat", north)
          .gte("map_lng", west)
          .lte("map_lng", east);
      }
      if (dismissed.length > 0)
        req = req.not("id", "in", `(${dismissed.join(",")})`);
      return req
        .order("boost_active", { ascending: false })
        .order("posted_at", { ascending: false })
        .order("id", { ascending: true })
        .range(offset + from, offset + Math.min(from + MAP_PAGE, cap) - 1);
    };
    const first = await page(0, true);
    if (first.error) throw first.error;
    const total = first.count ?? offset + (first.data?.length ?? 0);
    const rows: unknown[] = [...(first.data ?? [])];
    const more: number[] = [];
    for (
      let from = MAP_PAGE;
      from < Math.min(total - offset, cap);
      from += MAP_PAGE
    )
      more.push(from);
    const rest = await Promise.all(more.map((from) => page(from, false)));
    for (const r of rest) {
      if (r.error) throw r.error;
      rows.push(...(r.data ?? []));
    }
    // A vacancy that moved between pages while they were read shows once.
    const seen = new Set<string>();
    const jobs = (rows as Record<string, unknown>[])
      .map(toJob)
      .filter((j) => (seen.has(j.id) ? false : (seen.add(j.id), true)));
    // Advance by rows read, including overlaps, not by unique map pins.
    const next = offset + rows.length;
    return {
      jobs,
      total: Math.max(total, jobs.length),
      nextOffset: rows.length && next < total ? next : null,
    };
  } catch (e) {
    console.error("getMapJobs failed", e);
    return null;
  }
}

/** Exact count of open jobs matching [query] (for result headers + totals). */
export async function getJobCount(query: JobQuery = {}): Promise<number> {
  if (!hasSupabase()) return 0;
  try {
    const supabase = await createClient();
    let req = supabase
      .from(feedFor(query))
      .select("id", { count: "exact", head: true })
      .eq("status", "open");

    req = applyJobFilters(req, query);

    // Must match getOpenJobs' exclusions exactly — this count backs the live
    // "N vacancies" button, which has to agree with what actually renders.
    const dismissed = await dismissedJobIds(supabase);
    if (dismissed.length > 0)
      req = req.not("id", "in", `(${dismissed.join(",")})`);

    // The box over-counts its corners: a radius count reads only the
    // candidates' coordinates and measures exactly, matching the list.
    if (query.near && query.radiusKm) {
      let rows = supabase
        .from(feedFor(query))
        .select("id, lat, lng")
        .eq("status", "open");
      rows = orderJobs(applyJobFilters(rows, query), query);
      if (dismissed.length > 0)
        rows = rows.not("id", "in", `(${dismissed.join(",")})`);
      const { data, error } = await rows.limit(DISTANCE_POOL);
      if (error) throw error;
      const near = query.near;
      const r = query.radiusKm;
      return (data ?? []).filter(
        (j: { lat: number | null; lng: number | null }) =>
          (kmTo(near, j.lat, j.lng) ?? Infinity) <= r,
      ).length;
    }

    const { count, error } = await req;
    if (error) throw error;
    return count ?? 0;
  } catch (e) {
    console.error("getJobCount failed", e);
    return 0;
  }
}

/**
 * The same feed, read as the public sees it: the anon client, no session, no
 * per-seeker archive filter — and therefore cacheable.
 *
 * This pair is what the landing pages use (category, category × city, and the
 * region pages, which already worked this way). The distinction is the whole
 * reason those pages can be prerendered and served from the CDN: a read that
 * touches the session cannot be, no matter how cacheable the rest of the page
 * is. The trade is deliberate and matches what the region landings have done
 * since they shipped — a shared landing page shows the market, not one
 * visitor's edit of it, so a vacancy someone archived still appears there.
 * `/jobs` and the home feed keep the personal variants above.
 *
 * A publish or a close calls `revalidateTag("jobs")` (actions/employer.ts), so
 * a new posting appears immediately rather than at the end of the window —
 * which is what invariant #3 actually asks for.
 */
const PUBLIC_FEED_REVALIDATE = 300;

const _getPublicJobs = unstable_cache(
  async (query: JobQuery): Promise<Job[]> => {
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const supabase = createPublicClient();
    let req = supabase
      .from(feedFor(query))
      .select(`${JOB_CARD_COLUMNS},description`)
      .eq("status", "open");
    req = orderJobs(req, query);
    req = applyJobFilters(req, query).range(offset, offset + limit - 1);
    const { data, error } = await req;
    if (error) throw error;
    // Only the landing map uses a short preview. Full text stays on detail.
    const jobs = (data ?? []).map((row) => {
      const job = toJob(row);
      return { ...job, description: job.description?.slice(0, 480) ?? null };
    });
    return withPayEstimates(supabase, jobs);
  },
  ["public-job-cards"],
  { tags: ["jobs"], revalidate: PUBLIC_FEED_REVALIDATE },
);

/** Open jobs matching [query], shared by every visitor. See _getPublicJobs. */
export async function getPublicJobs(query: JobQuery = {}): Promise<Job[]> {
  if (!hasSupabase()) return [];
  try {
    return await _getPublicJobs(query);
  } catch (e) {
    console.error("getPublicJobs failed", e);
    return [];
  }
}

const _getPublicJobCount = unstable_cache(
  async (query: JobQuery): Promise<number> => {
    const supabase = createPublicClient();
    const req = applyJobFilters(
      supabase
        .from(feedFor(query))
        .select("id", { count: "exact", head: true })
        .eq("status", "open"),
      query,
    );
    const { count, error } = await req;
    if (error) throw error;
    return count ?? 0;
  },
  ["public-job-count"],
  { tags: ["jobs"], revalidate: PUBLIC_FEED_REVALIDATE },
);

/** Count for [query], shared by every visitor. See _getPublicJobs. */
export async function getPublicJobCount(query: JobQuery = {}): Promise<number> {
  if (!hasSupabase()) return 0;
  try {
    return await _getPublicJobCount(query);
  } catch (e) {
    console.error("getPublicJobCount failed", e);
    return 0;
  }
}

/** Distinct cities that currently have open jobs (for the region selector). */
// The region selector is the same for every visitor and changes rarely, but it
// renders on the home page and every category landing. Cache it (5-min window)
// so it stops scanning up to `limit` open-job rows on every request.
const _getCities = unstable_cache(
  async (limit: number): Promise<string[]> => {
    // Grouped in Postgres (0099): scanning rows stopped at the first 1000
    // open vacancies, so cities further down the feed never made the list.
    const set = new Set(await openCities(createPublicClient(), limit));
    return [...set].sort((a, b) => a.localeCompare(b));
  },
  ["cities"],
  { tags: ["jobs"], revalidate: 300 },
);

export async function getCities(limit = 1000): Promise<string[]> {
  if (!hasSupabase()) return [];
  try {
    return await _getCities(limit);
  } catch (e) {
    console.error("getCities failed", e);
    return [];
  }
}

/** Recent open jobs for the landing page. */
export async function getRecentJobs(limit = 6): Promise<Job[]> {
  if (!hasSupabase()) return [];
  try {
    const supabase = await createClient();
    const dismissed = await dismissedJobIds(supabase);
    let req = supabase
      .from("job_feed")
      .select(COLUMNS)
      .eq("status", "open")
      .or(REGULAR_PAY_FILTER)
      .order("boost_active", { ascending: false })
      .order("posted_at", { ascending: false })
      .limit(limit);
    if (dismissed.length > 0)
      req = req.not("id", "in", `(${dismissed.join(",")})`);
    const { data, error } = await req;
    if (error) throw error;
    return (data ?? []).map(toJob);
  } catch (e) {
    console.error("getRecentJobs failed", e);
    return [];
  }
}

const _getPublicJobById = unstable_cache(
  async (id: string): Promise<Job | null> => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("job_feed")
      .select(COLUMNS)
      .eq("id", id)
      .eq("status", "open")
      .maybeSingle();
    if (error) throw error;
    return data ? (await withPayEstimates(supabase, [toJob(data)]))[0] : null;
  },
  ["public-job"],
  { tags: ["jobs"], revalidate: PUBLIC_FEED_REVALIDATE },
);

/**
 * A single open vacancy as the public sees it — the read behind the vacancy
 * page, and the reason that page can be prerendered.
 *
 * Narrower than `getJobById` on purpose. That one reads through the session,
 * so an employer could open their own draft at its public URL; here the
 * `status = 'open'` filter is explicit and a draft or closed vacancy is a 404
 * for everyone, owner included. Employers preview and edit from
 * `/employer/jobs/[id]/edit`, which is where that belongs.
 */
export const getPublicJobById = cache(
  async (id: string): Promise<Job | null> => {
    if (!hasSupabase()) return null;
    try {
      return await _getPublicJobById(id);
    } catch (e) {
      console.error("getPublicJobById failed", e);
      return null;
    }
  },
);

/** A single job by id as the *caller* may see it (owners include drafts). */
export async function getJobById(id: string): Promise<Job | null> {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("job_feed")
      .select(COLUMNS)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? toJob(data) : null;
  } catch (e) {
    console.error("getJobById failed", e);
    return null;
  }
}

/**
 * Open jobs matched to the signed-in seeker's résumé, ranked by the shared
 * `recommended_jobs` RPC (0051) — the same algorithm the mobile app calls, so
 * both rank identically. Returns [] for a guest / no profile / no matches.
 */
export async function getRecommendedJobs(
  area: LocalArea | null = null,
): Promise<Job[]> {
  if (!hasSupabase()) return [];
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!user) return [];

    if (area) {
      const { data, error } = await supabase.rpc(
        "local_recommended_jobs",
        localJobArgs(area),
      );
      if (!error)
        return ((data ?? []) as Record<string, unknown>[])
          .filter((row) => row.salary_period !== "day")
          .map(toJob);
      if (!missingLocalRpc(error)) throw error;
    }
    const { data, error } = await supabase.rpc("recommended_jobs");
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[])
      .filter((row) => row.salary_period !== "day")
      .map(toJob);
  } catch (e) {
    console.error("getRecommendedJobs failed", e);
    throw new Error("Recommended jobs unavailable", { cause: e });
  }
}

/** Ids of all open jobs (for the sitemap). Capped to keep the sitemap sane. */
export async function getAllJobIds(limit = 1000): Promise<string[]> {
  if (!hasSupabase()) return [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("job_feed")
      .select("id")
      .eq("status", "open")
      .limit(limit);
    if (error) throw error;
    return (data ?? []).map((r) => String((r as { id: unknown }).id));
  } catch (e) {
    console.error("getAllJobIds failed", e);
    return [];
  }
}

/** Minimal per-job shape the sitemap needs. `categoryName` + `city` let
 * the caller compute per-category and per-city×category `lastmod` from
 * one query rather than N+N×M round trips. */
export interface SitemapJob {
  id: string;
  companyId: string | null;
  postedAt: string | null;
  categoryName: string | null;
  city: string | null;
  region: string | null;
  district: string | null;
  salaryPeriod: string | null;
}

/** Every open job (id, postedAt, category, city) tuple — for the sitemap. The
 * API answers at most 1 000 rows at a time, so they are read page by page. */
export async function getAllJobsForSitemap(): Promise<SitemapJob[]> {
  if (!hasSupabase()) return [];
  try {
    return await readSitemapJobs(await createClient());
  } catch (e) {
    console.error("getAllJobsForSitemap failed", e);
    return [];
  }
}

async function readSitemapJobs(
  supabase: ReturnType<typeof createPublicClient>,
): Promise<SitemapJob[]> {
  const data = await readAllPages((from, to) =>
    supabase
      .from("job_feed")
      .select(
        "id, company_id, posted_at, category_name, city, region, district, salary_period",
      )
      .eq("status", "open")
      .order("posted_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  return data.map((r) => {
    const row = r as Record<string, unknown>;
    const text = (v: unknown) => (v == null ? null : String(v));
    return {
      id: String(row.id),
      companyId: text(row.company_id),
      postedAt: text(row.posted_at),
      categoryName: text(row.category_name),
      city: text(row.city),
      region: text(row.region),
      district: text(row.district),
      salaryPeriod: text(row.salary_period),
    };
  });
}

const _getLandingPlaces = unstable_cache(
  async (): Promise<[string, LandingPlace][]> => [
    ...landingPlaces(await readSitemapJobs(createPublicClient())),
  ],
  ["landing-places"],
  { tags: ["jobs"], revalidate: 300 },
);

/** The indexable place pages of one trade (its "by city" links). */
export async function getCategoryPlaces(categoryName: string) {
  if (!hasSupabase()) return [];
  try {
    return placesOfCategory(await _getLandingPlaces(), categoryName);
  } catch (e) {
    console.error("getCategoryPlaces failed", e);
    return [];
  }
}
