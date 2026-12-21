"use server";

import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { listFilters, savedFilters, hasFacet } from "@/lib/saved-filters";
import { revalidatePath } from "next/cache";

import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

export interface SaveSearchResult {
  ok?: boolean;
  signedOut?: boolean;
  error?: boolean;
  /** The plan's saved-search limit is reached (0115); the number is the limit. */
  limit?: number;
}

/**
 * Saves the current search criteria for the signed-in seeker. Guest-first: if
 * the visitor isn't authenticated it returns `signedOut` (the caller sends them
 * to sign in and back — the search itself lives in the URL, so nothing is
 * lost). RLS confines the row to the owner via profile_id = auth.uid().
 */
export async function saveSearch(input: {
  locale: string;
  name: string;
  keywords?: string;
  city?: string;
  dailyPay?: boolean;
  filters?: Record<string, string>;
}): Promise<SaveSearchResult> {
  if (input.dailyPay !== undefined && typeof input.dailyPay !== "boolean")
    return { error: true };
  const name = input.name.trim();
  const keywords = input.keywords?.trim() || null;
  const city = input.city?.trim() || null;
  const literalKeywords = keywords?.replace(/[%_\\\s]+/g, "") || null;

  if (!name || name.length > 120) return { error: true };
  const filters = savedFilters(input.filters ?? {});
  if (!literalKeywords && !city && !hasFacet(filters)) return { error: true };
  if (!hasSupabase()) return { error: true };

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError && !isAuthSessionMissingError(authError))
      return { error: true };
    if (!user) return { signedOut: true };

    const { error } = await supabase.from("saved_searches").insert({
      profile_id: user.id,
      name,
      ...(Object.keys(filters).length
        ? { filters: { ...filters, ...listFilters(filters) } }
        : {}),
      keywords: literalKeywords ? keywords : null,
      city,
      // Old deployments can still store ordinary searches. Never retry a
      // daily insert without its filter if the column is unavailable.
      ...(input.dailyPay === true ? { daily_pay: true } : {}),
    });
    if (error) {
      if (error.message.includes("saved_search_limit")) {
        const limit = Number.parseInt(error.hint ?? "", 10);
        return { limit: Number.isFinite(limit) ? limit : 0 };
      }
      console.error("saveSearch failed", error.message);
      return { error: true };
    }

    revalidatePath(`/${input.locale}/account/saved-searches`);
    return { ok: true };
  } catch (e) {
    console.error("saveSearch failed", e);
    return { error: true };
  }
}

/** Removes a saved search (scoped to `profile_id = user.id` + RLS). */
export async function deleteSavedSearch(
  id: string,
  locale: string,
): Promise<{ ok: boolean; signedOut?: boolean }> {
  const trimmed = id.trim();
  if (!trimmed || !hasSupabase()) return { ok: false };

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError && !isAuthSessionMissingError(authError))
      return { ok: false };
    if (!user) return { ok: false, signedOut: true };

    const { error } = await supabase
      .from("saved_searches")
      .delete()
      .eq("id", trimmed)
      .eq("profile_id", user.id);
    if (error) {
      console.error("deleteSavedSearch failed", error.message);
      return { ok: false };
    }

    revalidatePath(`/${locale}/account/saved-searches`);
    return { ok: true };
  } catch (e) {
    console.error("deleteSavedSearch failed", e);
    return { ok: false };
  }
}
