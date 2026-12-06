"use server";

import { coarse, parsePoint } from "@/lib/commute";
import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

/**
 * Stores the signed-in seeker's home point on their profile — snapped to the
 * ~500 m grid, never the exact point (that stays in the browser). RLS lets
 * only the owner read it back; `applicant_locations` (0027) shows it to the
 * owner of a job they applied to. A guest has no profile: a no-op.
 * Pass null to forget it.
 */
export async function saveHomePoint(
  point: { lat: number; lng: number } | null,
): Promise<{ ok: boolean }> {
  if (!hasSupabase()) return { ok: false };
  const parsed = point ? parsePoint(`${point.lat},${point.lng}`) : null;
  if (point && !parsed) return { ok: false };
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: true };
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
export async function loadHomePoint(): Promise<{
  lat: number;
  lng: number;
} | null> {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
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
