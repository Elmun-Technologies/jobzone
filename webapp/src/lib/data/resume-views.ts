import "server-only";

import { createClient } from "@/lib/supabase/server";

import { hasSupabase } from "./supabase-env";

/**
 * "Who viewed my résumé" (0115). An employer opening a seeker's résumé is
 * logged by the database (one row per company, seeker and day); the seeker
 * sees how many companies looked in 30 days, and the list on a plan with
 * `resume_views`.
 */

export interface ResumeViewer {
  companyId: string;
  companyName: string;
  companySlug: string;
  logoUrl: string | null;
  viewedAt: string;
  views: number;
}

/** Logged by the employer's applicant page. Never breaks the page. */
export async function logResumeView(profileId: string): Promise<void> {
  if (!hasSupabase() || !profileId) return;
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("log_resume_view", {
      p_profile_id: profileId,
    });
    if (error) console.error("logResumeView failed", error.message);
  } catch (e) {
    console.error("logResumeView failed", e);
  }
}

/** Companies that opened the caller's résumé in 30 days. */
export async function getMyResumeViewCount(): Promise<number> {
  if (!hasSupabase()) return 0;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("my_resume_view_count");
    if (error) throw error;
    return typeof data === "number" ? data : 0;
  } catch (e) {
    console.error("getMyResumeViewCount failed", e);
    return 0;
  }
}

/**
 * The list, or `null` when the caller's plan does not include it (the page
 * then shows the count and the plan that opens it).
 */
export async function getMyResumeViews(): Promise<ResumeViewer[] | null> {
  if (!hasSupabase()) return [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("my_resume_views");
    if (error) {
      if (error.message.includes("entitlement_required")) return null;
      throw error;
    }
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      companyId: String(r.company_id ?? ""),
      companyName: String(r.company_name ?? ""),
      companySlug: String(r.company_slug ?? ""),
      logoUrl: typeof r.logo_url === "string" ? r.logo_url : null,
      viewedAt: String(r.viewed_at ?? ""),
      views: Number(r.views ?? 1),
    }));
  } catch (e) {
    console.error("getMyResumeViews failed", e);
    return [];
  }
}
