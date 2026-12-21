"use server";

import { coarse, parsePoint } from "@/lib/commute";
import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

/**
 * Stores the signed-in seeker's home point on their profile — snapped to the
 * ~500 m grid, never the exact point (that stays in the browser). RLS lets
 * the owner read it back. An employer sees a further rounded area only
 * for an active application and an explicit opt-in (0133). Compare the
 * expected owner to the current session in case another tab switched accounts.
 * Pass null to forget it.
 */
export async function saveHomePoint(
  point: { lat: number; lng: number } | null,
  expectedOwner: string,
): Promise<{ ok: boolean }> {
  if (!hasSupabase()) return { ok: false };
  const parsed = point ? parsePoint(`${point.lat},${point.lng}`) : null;
  if (point && !parsed) return { ok: false };
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || user.id !== expectedOwner) return { ok: false };
    const c = parsed ? coarse(parsed) : null;
    const { error } = await supabase
      .from("profiles")
      .update({ lat: c?.lat ?? null, lng: c?.lng ?? null })
      .eq("id", user.id);
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}

/** The signed-in seeker's stored (coarse) home point, or null. */
export async function loadHomePoint(expectedOwner: string): Promise<{
  lat: number;
  lng: number;
} | null> {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || user.id !== expectedOwner) return null;
    const { data } = await supabase
      .from("profiles")
      .select("lat, lng")
      .eq("id", user.id)
      .maybeSingle();
    const lat = (data as { lat: number | null } | null)?.lat;
    const lng = (data as { lng: number | null } | null)?.lng;
    return lat != null && lng != null ? { lat, lng } : null;
  } catch {
    return null;
  }
}
