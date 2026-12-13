import "server-only";

import { isAdminUser } from "@/lib/auth/admin-role";
import { getCurrentUser } from "@/lib/auth/user";
import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

export interface VerificationRequestRow {
  profileId: string;
  fullName: string;
  headline: string | null;
  phone: string | null;
  city: string | null;
  /** Asked on a plan with `fast_verification`: the head of the queue. */
  priority: boolean;
  createdAt: string;
}

/**
 * Pending worker-verification requests (0119
 * `admin_worker_verification_queue`), priority first, then oldest. The RPC
 * checks `is_admin()` on the caller's own JWT, so this reads with the admin's
 * cookie client, not the service role. Null when it cannot be read.
 */
export async function getVerificationQueue(): Promise<
  VerificationRequestRow[] | null
> {
  if (!hasSupabase()) return null;
  if (!isAdminUser(await getCurrentUser())) throw new Error("admin only");
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(
      "admin_worker_verification_queue",
    );
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      profileId: String(r.profile_id),
      fullName: r.full_name ? String(r.full_name) : "—",
      headline: r.headline ? String(r.headline) : null,
      phone: r.phone ? String(r.phone) : null,
      city: r.city ? String(r.city) : null,
      priority: r.priority === true,
      createdAt: String(r.created_at ?? ""),
    }));
  } catch (e) {
    console.error("getVerificationQueue failed", e);
    return null;
  }
}
