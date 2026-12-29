import "server-only";

import { unstable_cache } from "next/cache";

import type { LocalArea } from "@/lib/local-area";
import { localJobArgs } from "@/lib/local-job-feed";
import { apostrophesAsWildcard } from "@/lib/search-term";
import { createPublicClient } from "@/lib/supabase/server";

import { getOpenJobs } from "./jobs";
import { toCompany, toJob, toReview } from "./mappers";
import { readAllPages } from "./read-all-pages";
import { hasSupabase } from "./supabase-env";
import type { Company, CompanyReview, CompanyWithJobs, Job } from "./types";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeIlike(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&");
}

/** Average review rating + review count, keyed by company id. */
export type CompanyRatings = Record<string, { avg: number; count: number }>;

/**
 * Public company reputation (from the `company_rating_summary` view) for the
 * map's "by rating" facet. Anonymous-safe; degrades to `{}` on error.
 */
// Public rating summary for the landing/explore map — same for every visitor,
// changes only when a review lands. Cache it (5-min window) so the map stops
// re-reading the whole summary on every page load.
const _getCompanyRatings = unstable_cache(
  async (): Promise<CompanyRatings> => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("company_rating_summary")
      .select("company_id, avg_rating, review_count");
    if (error) throw error;
    const out: CompanyRatings = {};
    for (const r of data ?? []) {
      out[r.company_id as string] = {
        avg: Number(r.avg_rating) || 0,
        count: Number(r.review_count) || 0,
      };
    }
    return out;
  },
  ["company-ratings"],
  { tags: ["reviews"], revalidate: 300 },
);

export async function getCompanyRatings(): Promise<CompanyRatings> {
  if (!hasSupabase()) return {};
  try {
    return await _getCompanyRatings();
  } catch (e) {
    console.error("getCompanyRatings failed", e);
    return {};
  }
}

/** One company's rating from `company_rating_summary`; zeroed if it has no reviews yet. */
export async function getCompanyRating(
  companyId: string,
): Promise<{ avg: number; count: number }> {
  const empty = { avg: 0, count: 0 };
  const trimmed = companyId.trim();
  if (!hasSupabase() || !UUID_RE.test(trimmed)) return empty;
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("company_rating_summary")
      .select("avg_rating, review_count")
      .eq("company_id", trimmed)
      .maybeSingle();
    if (error) throw error;
    if (!data) return empty;
    return {
      avg: Number(data.avg_rating) || 0,
      count: Number(data.review_count) || 0,
    };
  } catch (e) {
    console.error("getCompanyRating failed", e);
    return empty;
  }
}

// Directory order is request-specific. Keep both variants outside the
// shared profile and rating caches. Only the public company projection is
// needed, even when the caller chose an area from their private profile.
async function directoryRows(
  supabase: ReturnType<typeof createPublicClient>,
  area: LocalArea | null,
  needle: string,
  limit: number,
): Promise<Record<string, unknown>[]> {
  const pattern = needle
    ? `%${apostrophesAsWildcard(escapeIlike(needle))}%`
    : "";
  if (area) {
    // The RPC removes blocked companies and sorts the entire directory.
    // Keep the name filter on the same request and preserve the SQL order.
    let local = supabase.rpc("local_companies", localJobArgs(area)).select("*");
    if (pattern) local = local.ilike("name", pattern);
    const { data, error } = await local.limit(limit);
    if (!error) return data ?? [];
    if (error.code !== "PGRST202" && error.code !== "42883") throw error;
  }

  let req = supabase
    .from("companies")
    .select("id, name, logo_url, about, industry, headquarters, is_verified")
    .is("blocked_at", null)
    .order("is_verified", { ascending: false })
    .order("name", { ascending: true });
  if (pattern) req = req.ilike("name", pattern);
  const { data, error } = await req.limit(limit);
  if (error) throw error;
  return data ?? [];
}

/** Directory rows and the nationwide vacancy count for each listed company. */
export async function getCompanies(opts?: {
  area?: LocalArea | null;
  q?: string;
  limit?: number;
}): Promise<CompanyWithJobs[]> {
  const limit = Math.min(Math.max(1, opts?.limit ?? 48), 200);
  const needle = opts?.q?.trim().slice(0, 120) ?? "";

  // Online-only: without a configured backend there is nothing to show.
  if (!hasSupabase()) return [];

  try {
    const supabase = createPublicClient();
    const rows = await directoryRows(
      supabase,
      opts?.area ?? null,
      needle,
      limit,
    );
    const companies = rows.map(toCompany);
    if (companies.length === 0) return [];

    // Bounded count: only open jobs belonging to the listed companies.
    const ids = companies.map((c) => c.id);
    const counts = new Map<string, number>();
    const { data: jobRows, error: jobError } = await supabase
      .from("job_feed")
      .select("company_id")
      .eq("status", "open")
      .in("company_id", ids);
    if (jobError) {
      console.error("getCompanies open-job count failed", jobError);
    } else {
      for (const row of jobRows ?? []) {
        const id = String((row as { company_id: unknown }).company_id);
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }

    return companies.map((c) => ({ ...c, openJobs: counts.get(c.id) ?? 0 }));
  } catch (e) {
    console.error("getCompanies failed", e);
    return [];
  }
}

// Everything a company's public profile shows is the same for every visitor,
// so all three reads below go through the anon client and a shared cache
// window. Reading them through the session client is what kept that page —
// one of the site's indexable surfaces — rendering per request. Company edits
// flush "companies"; a publish, close or edit flushes "jobs".
const COMPANY_REVALIDATE = 300;

const _getCompanyById = unstable_cache(
  async (id: string): Promise<Company | null> => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("companies")
      .select("*")
      .eq("id", id)
      .is("blocked_at", null)
      .maybeSingle();
    if (error) throw error;
    return data
      ? { ...toCompany(data), isImportSource: data.import_is_source === true }
      : null;
  },
  ["company"],
  { tags: ["companies"], revalidate: COMPANY_REVALIDATE },
);

/** A company profile by id, or null. */
export async function getCompanyById(id: string): Promise<Company | null> {
  const trimmed = id.trim();
  if (!hasSupabase() || !UUID_RE.test(trimmed)) return null;
  try {
    return await _getCompanyById(trimmed);
  } catch (e) {
    console.error("getCompanyById failed", e);
    return null;
  }
}

// Only this public boolean is cached on the company page. Identity and
// pending requests are checked again on the authenticated onboarding route.
const _isCompanyClaimable = unstable_cache(
  async (id: string) => {
    const { data, error } = await createPublicClient().rpc(
      "is_company_claimable",
      {
        p_company_id: id,
      },
    );
    if (error) throw error;
    return data === true;
  },
  ["company-claimable"],
  { tags: ["companies"], revalidate: COMPANY_REVALIDATE },
);

export async function isCompanyClaimable(id: string): Promise<boolean> {
  if (!hasSupabase() || !UUID_RE.test(id)) return false;
  try {
    return await _isCompanyClaimable(id);
  } catch {
    // A transient error must not hide the vacancy list or expose an action.
    return false;
  }
}

const _getCompanyJobs = unstable_cache(
  async (companyId: string): Promise<Job[]> => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("job_feed")
      .select("*")
      .eq("company_id", companyId)
      .eq("status", "open")
      .order("posted_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map(toJob);
  },
  ["company-jobs"],
  { tags: ["jobs"], revalidate: COMPANY_REVALIDATE },
);

/** Open jobs posted by a company. */
export async function getCompanyJobs(companyId: string): Promise<Job[]> {
  const trimmed = companyId.trim();
  if (!hasSupabase() || !UUID_RE.test(trimmed)) return [];
  try {
    return await _getCompanyJobs(trimmed);
  } catch (e) {
    console.error("getCompanyJobs failed", e);
    return [];
  }
}

const _getCompanyReviews = unstable_cache(
  async (companyId: string): Promise<CompanyReview[]> => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("company_reviews")
      .select("id, rating, body, created_at")
      .eq("company_id", companyId)
      .is("hidden_at", null)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) throw error;
    return (data ?? []).map(toReview);
  },
  ["company-reviews"],
  { tags: ["reviews"], revalidate: COMPANY_REVALIDATE },
);

/** Public reviews for a company (author names require auth, so omitted). */
export async function getCompanyReviews(
  companyId: string,
): Promise<CompanyReview[]> {
  const trimmed = companyId.trim();
  if (!hasSupabase() || !UUID_RE.test(trimmed)) return [];
  try {
    return await _getCompanyReviews(trimmed);
  } catch (e) {
    console.error("getCompanyReviews failed", e);
    return [];
  }
}

/** Every unblocked company, with what decides whether the sitemap lists it:
 * whether its profile says anything about itself, and whether it is really an
 * import channel's card (see `companyIndexable`). Anonymous-safe. */
export async function getSitemapCompanies(): Promise<
  { id: string; hasAbout: boolean; isImportSource: boolean }[]
> {
  if (!hasSupabase()) return [];
  try {
    const supabase = createPublicClient();
    const data = await readAllPages((from, to) =>
      supabase
        .from("companies")
        .select("id, about, import_is_source")
        .is("blocked_at", null)
        .order("id")
        .range(from, to),
    );
    return data.map((r) => {
      const row = r as {
        id: unknown;
        about: unknown;
        import_is_source: unknown;
      };
      return {
        id: String(row.id),
        hasAbout: typeof row.about === "string" && row.about.trim() !== "",
        isImportSource: row.import_is_source === true,
      };
    });
  } catch (e) {
    console.error("getSitemapCompanies failed", e);
    return [];
  }
}

// Re-export for convenience on the company page.
export { getOpenJobs };
