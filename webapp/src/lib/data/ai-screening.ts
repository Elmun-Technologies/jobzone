import "server-only";

import {
  readConfig,
  readDetail,
  readMyScreening,
  readMyScreenings,
  readQuota,
  readResults,
  readTracks,
  type JobScreeningConfig,
  type MyScreening,
  type ScreeningDetail,
  type ScreeningQuota,
  type ScreeningResult,
  type ScreeningStatus,
  type ScreeningTrack,
} from "@/lib/ai-screening";
import { createClient } from "@/lib/supabase/server";

import { hasSupabase } from "./supabase-env";

/**
 * Readers for AI screening (0121/0125). Every one is a definer RPC that checks
 * who is asking: a candidate reads their own session (never a score), a
 * vacancy's owner reads its results. No client reads the tables.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The caller's screening for one application; null when there is none. */
export async function getMyScreening(
  applicationId: string,
): Promise<MyScreening | null> {
  if (!hasSupabase() || !UUID_RE.test(applicationId)) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("my_screening", {
      p_application: applicationId,
    });
    // "not authorized" is both "not yours" and "no screening": nothing to show.
    if (error) return null;
    return readMyScreening(data);
  } catch (e) {
    console.error("getMyScreening failed", e);
    return null;
  }
}

/** Application → screening status, for the applications list. */
export async function getMyScreenings(): Promise<Map<string, ScreeningStatus>> {
  if (!hasSupabase()) return new Map();
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("my_screenings");
    if (error) throw error;
    return readMyScreenings(data);
  } catch (e) {
    // The list works without the screening prompts.
    console.error("getMyScreenings failed", e);
    return new Map();
  }
}

export async function getScreeningTracks(): Promise<ScreeningTrack[]> {
  if (!hasSupabase()) return [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("screening_tracks_public");
    if (error) throw error;
    return readTracks(data);
  } catch (e) {
    console.error("getScreeningTracks failed", e);
    return [];
  }
}

/** The employer's interviews: the month, the packs, and whether it is on. */
export async function getScreeningQuota(): Promise<ScreeningQuota> {
  if (!hasSupabase()) return readQuota(null);
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("my_screening_quota");
    if (error) throw error;
    return readQuota(data);
  } catch (e) {
    console.error("getScreeningQuota failed", e);
    return readQuota(null);
  }
}

export async function getJobScreeningConfig(
  jobId: string,
): Promise<JobScreeningConfig | null> {
  if (!hasSupabase() || !UUID_RE.test(jobId)) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("job_screening_config", {
      p_job: jobId,
    });
    if (error) throw error;
    return readConfig(data);
  } catch (e) {
    console.error("getJobScreeningConfig failed", e);
    return null;
  }
}

/** The vacancy's candidates, ranked by the database. */
export async function getJobScreeningResults(
  jobId: string,
): Promise<ScreeningResult[]> {
  if (!hasSupabase() || !UUID_RE.test(jobId)) return [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("job_screening_results", {
      p_job: jobId,
    });
    if (error) throw error;
    return readResults(data);
  } catch (e) {
    console.error("getJobScreeningResults failed", e);
    return [];
  }
}

/** One candidate's test and interview, for the vacancy's owner. */
export async function getScreeningDetail(
  applicationId: string,
): Promise<ScreeningDetail | null> {
  if (!hasSupabase() || !UUID_RE.test(applicationId)) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("screening_detail", {
      p_application: applicationId,
    });
    if (error) return null;
    return readDetail(data);
  } catch (e) {
    console.error("getScreeningDetail failed", e);
    return null;
  }
}

/** A vacancy's title, company and category, to confirm ownership and suggest a track. */
export async function getScreeningJob(jobId: string): Promise<{
  title: string;
  companyId: string;
  categorySlug: string | null;
} | null> {
  if (!hasSupabase() || !UUID_RE.test(jobId)) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("jobs")
      .select("title, company_id, job_categories(slug)")
      .eq("id", jobId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const r = data as Record<string, unknown>;
    const cat = r.job_categories as
      { slug?: unknown } | { slug?: unknown }[] | null;
    const slug = Array.isArray(cat) ? cat[0]?.slug : cat?.slug;
    return {
      title: String(r.title ?? ""),
      companyId: String(r.company_id ?? ""),
      categorySlug: typeof slug === "string" && slug ? slug : null,
    };
  } catch (e) {
    console.error("getScreeningJob failed", e);
    return null;
  }
}
