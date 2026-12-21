import "server-only";
import { savedFilters } from "@/lib/saved-filters";

import { createClient } from "@/lib/supabase/server";

import { hasSupabase } from "./supabase-env";

export interface SavedSearch {
  id: string;
  name: string;
  keywords: string | null;
  city: string | null;
  dailyPay: boolean;
  filters?: Record<string, string>;
  createdAt: string | null;
}

/**
 * The signed-in seeker's saved searches (newest first). Returns `[]` for guest
 * or offline mode, and throws on backend failure so `/account/saved-searches`
 * renders retry rather than pretending the user has no saved searches.
 */
export async function getSavedSearches(): Promise<SavedSearch[]> {
  if (!hasSupabase()) return [];
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!user) return [];
    const { data, error } = await supabase
      .from("saved_searches")
      // Read the owner's small row in one request on both schema versions.
      // The projection below keeps internal fields on the server.
      .select("*")
      .eq("profile_id", user.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        name: String(row.name ?? ""),
        keywords: typeof row.keywords === "string" ? row.keywords : null,
        city: typeof row.city === "string" ? row.city : null,
        ...(row.filters
          ? { filters: savedFilters(row.filters as Record<string, unknown>) }
          : {}),
        dailyPay: row.daily_pay === true,
        createdAt: typeof row.created_at === "string" ? row.created_at : null,
      };
    });
  } catch (e) {
    console.error("getSavedSearches failed", e);
    throw new Error("Saved searches unavailable", { cause: e });
  }
}
