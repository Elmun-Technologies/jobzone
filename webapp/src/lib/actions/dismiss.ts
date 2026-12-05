"use server";

import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

export interface ToggleDismissResult {
  dismissed: boolean;
  signedOut?: boolean;
  /** The write failed — `dismissed` carries the state that is still true on
   * the server, so the caller can put its optimistic UI back. */
  error?: boolean;
}

/**
 * Toggles a job as "archived" / not interested for the signed-in seeker —
 * mirrors toggleBookmark's shape. A dismissed job is excluded from the open-
 * jobs feed (getOpenJobs / getRecentJobs, 0052) but stays visible if bookmarked
 * or linked to directly; toggling again restores it to the feed.
 */
export async function toggleDismiss(
  jobId: string,
  previousDismissed = false,
): Promise<ToggleDismissResult> {
  const id = jobId.trim();
  if (!id || !hasSupabase()) {
    return { dismissed: previousDismissed, error: true };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    // No session is a guest, not a failure: getUser() reports it as
    // AuthSessionMissingError, which used to error out a signed-out visitor
    // (the résumé wizard rendered the error page instead of the form).
    if (authError && !isAuthSessionMissingError(authError))
      return { dismissed: previousDismissed, error: true };
    if (!user) return { dismissed: false, signedOut: true };

    const { data: existing, error: selectError } = await supabase
      .from("dismissed_jobs")
      .select("job_id")
      .eq("profile_id", user.id)
      .eq("job_id", id)
      .maybeSingle();
    if (selectError) return { dismissed: previousDismissed, error: true };

    if (existing) {
      const { error } = await supabase
        .from("dismissed_jobs")
        .delete()
        .eq("profile_id", user.id)
        .eq("job_id", id);
      if (error) return { dismissed: true, error: true };
      return { dismissed: false };
    }

    const { error } = await supabase
      .from("dismissed_jobs")
      .insert({ profile_id: user.id, job_id: id });
    // 23505 = the row already exists, which is the state the user asked for.
    if (error && error.code !== "23505") {
      return { dismissed: false, error: true };
    }
    return { dismissed: true };
  } catch (e) {
    console.error("toggleDismiss failed", e);
    return { dismissed: previousDismissed, error: true };
  }
}
