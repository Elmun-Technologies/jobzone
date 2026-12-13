"use server";

import { revalidatePath, revalidateTag } from "next/cache";

import { hasSupabase } from "@/lib/data/supabase-env";
import { limitFromError } from "@/lib/plan-limit";
import { createClient } from "@/lib/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface HighlightState {
  /** The look the vacancy now has. */
  kind?: "brand" | "premium";
  /** This month's Brend highlights are used up; the plan's number. */
  limit?: number;
  /** The plan has no highlights. */
  locked?: boolean;
  error?: boolean;
}

/**
 * Lights up one of the caller's open vacancies with the plan's look (0118
 * `plan_highlight_job`): Premium on Pro, else Brend within the month's count.
 * The database checks ownership, the plan and the count.
 */
export async function highlightJob(
  jobId: string,
  locale: string,
): Promise<HighlightState> {
  if (!UUID_RE.test(jobId) || !hasSupabase()) return { error: true };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("plan_highlight_job", {
      p_job_id: jobId,
    });
    const limit = limitFromError(error, "brand_listing_limit");
    if (limit !== undefined) return { limit };
    if (error?.message?.includes("entitlement_required")) {
      return { locked: true };
    }
    if (error) {
      console.error("highlightJob failed", error.message);
      return { error: true };
    }
    revalidateTag("jobs", "max");
    revalidatePath(`/${locale}/employer/jobs`);
    return { kind: data === "premium" ? "premium" : "brand" };
  } catch (e) {
    console.error("highlightJob failed", e);
    return { error: true };
  }
}

/**
 * Counts one open of a job page (0118 `log_job_view`). Fire-and-forget: a
 * failure never reaches the visitor.
 */
export async function logJobView(jobId: string): Promise<void> {
  if (!UUID_RE.test(jobId) || !hasSupabase()) return;
  try {
    const supabase = await createClient();
    await supabase.rpc("log_job_view", { p_job_id: jobId });
  } catch {
    // Analytics only.
  }
}
