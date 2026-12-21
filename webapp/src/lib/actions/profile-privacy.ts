"use server";

import { getCurrentUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

export async function setProfileVisibility(
  account: string,
  option: "offers" | "area",
  enabled: boolean,
): Promise<boolean> {
  if (
    typeof enabled !== "boolean" ||
    (option !== "offers" && option !== "area")
  )
    return false;
  try {
    const user = await getCurrentUser();
    // A previous tab should never update the account signed in after it.
    if (!user || user.id !== account) return false;
    const field =
      option === "offers" ? "is_open_to_work" : "share_commute_area";
    const db = await createClient();
    const { data, error } = await db
      .from("profiles")
      .update({ [field]: enabled })
      .eq("id", user.id)
      .eq("role", "job_seeker")
      .select("is_open_to_work,share_commute_area")
      .single();
    return !error && data?.[field] === enabled;
  } catch {
    return false;
  }
}
