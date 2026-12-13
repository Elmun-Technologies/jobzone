"use server";

import { revalidatePath } from "next/cache";

import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Approves or turns down one worker-verification request (0119
 * `admin_decide_worker_verification`: is_admin()-gated, audited; approving
 * sets the mark through `admin_set_worker_verification`).
 */
export async function decideVerification(
  profileId: string,
  approve: boolean,
  note: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!UUID_RE.test(profileId)) return { ok: false, error: "Notoʻgʻri ID" };
  if (!hasSupabase()) return { ok: false, error: "Baza ulanmagan" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_decide_worker_verification", {
    p_profile: profileId,
    p_approve: approve,
    p_note: note.trim().slice(0, 500) || null,
  });
  if (error) {
    console.error("decideVerification failed", error.message);
    return {
      ok: false,
      error: error.message.includes("no_pending_request")
        ? "Bu soʻrov allaqachon koʻrib chiqilgan"
        : "Amal bajarilmadi — qaytadan urinib koʻring",
    };
  }
  revalidatePath("/[locale]/admin/verification", "page");
  return { ok: true };
}
