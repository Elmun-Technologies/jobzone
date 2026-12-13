"use server";

import { revalidatePath } from "next/cache";

import { hasSupabase } from "@/lib/data/supabase-env";
import { limitFromError } from "@/lib/plan-limit";
import { createClient } from "@/lib/supabase/server";

export interface BroadcastState {
  /** Applications sent. */
  sent?: number;
  /** This month's broadcasts are used up; the plan's number. */
  limit?: number;
  /** The plan has no broadcast. */
  locked?: boolean;
  error?: boolean;
}

/**
 * Sends the caller's résumé to their best-matching open vacancies (0119
 * `broadcast_resume`): ordinary applications, so every application rule still
 * applies; the database checks the plan and the month's count.
 */
export async function broadcastResume(locale: string): Promise<BroadcastState> {
  if (!hasSupabase()) return { error: true };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("broadcast_resume", {
      p_count: 5,
    });
    const limit = limitFromError(error, "resume_broadcast_limit");
    if (limit !== undefined) return { limit };
    if (error?.message?.includes("entitlement_required")) {
      return { locked: true };
    }
    if (error) {
      console.error("broadcastResume failed", error.message);
      return { error: true };
    }
    const sent = Number((data as Record<string, unknown> | null)?.sent ?? 0);
    revalidatePath(`/${locale}/account/recommended`);
    revalidatePath(`/${locale}/account/applications`);
    return { sent };
  } catch (e) {
    console.error("broadcastResume failed", e);
    return { error: true };
  }
}

/**
 * Asks for the caller's documents to be checked (0119
 * `request_worker_verification`). The queue order (fast_verification) is set
 * by the database from the plan.
 */
export async function requestVerification(
  locale: string,
): Promise<{ ok: boolean }> {
  if (!hasSupabase()) return { ok: false };
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("request_worker_verification");
    if (error) {
      console.error("requestVerification failed", error.message);
      return { ok: false };
    }
    revalidatePath(`/${locale}/account/verification`);
    return { ok: true };
  } catch (e) {
    console.error("requestVerification failed", e);
    return { ok: false };
  }
}
