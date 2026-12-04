"use server";

import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

export interface ToggleResult {
  saved: boolean;
  signedOut?: boolean;
  /** The write failed — `saved` carries the state that is still true on the
   * server, so the caller can put its optimistic UI back. */
  error?: boolean;
}

/** Toggles a bookmark for the signed-in user; returns the new saved state. */
export async function toggleBookmark(
  jobId: string,
  previousSaved = false,
): Promise<ToggleResult> {
  const id = jobId.trim();
  if (!id || !hasSupabase()) return { saved: previousSaved, error: true };

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError) return { saved: previousSaved, error: true };
    if (!user) return { saved: false, signedOut: true };

    const { data: existing, error: selectError } = await supabase
      .from("bookmarks")
      .select("id")
      .eq("profile_id", user.id)
      .eq("job_id", id)
      .maybeSingle();
    if (selectError) return { saved: previousSaved, error: true };

    if (existing) {
      const { error } = await supabase
        .from("bookmarks")
        .delete()
        .eq("id", (existing as { id: string }).id)
        .eq("profile_id", user.id);
      if (error) return { saved: true, error: true };
      return { saved: false };
    }

    const { error } = await supabase
      .from("bookmarks")
      .insert({ profile_id: user.id, job_id: id });
    // 23505 = unique(profile_id, job_id): a double tap raced us and the
    // bookmark exists, which is the state the user asked for — not an error.
    if (error && error.code !== "23505") return { saved: false, error: true };
    return { saved: true };
  } catch (e) {
    console.error("toggleBookmark failed", e);
    return { saved: previousSaved, error: true };
  }
}
