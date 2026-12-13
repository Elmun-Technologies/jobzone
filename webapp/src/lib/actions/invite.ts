"use server";

import { hasSupabase } from "@/lib/data/supabase-env";
import { limitFromError } from "@/lib/plan-limit";
import { createClient } from "@/lib/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface InviteState {
  ok?: boolean;
  error?: boolean;
  /** The plan's monthly invite limit was reached (0117); the number. */
  limit?: number;
}

/**
 * Invite a recommended candidate to a job. The `invite_candidate` RPC
 * (`0050`/`0079`/`0097`) is gated to the job owner, validates that the vacancy
 * is open/unblocked and the candidate is active, and notifies the candidate
 * idempotently per `(job, candidate)`.
 */
export async function inviteCandidate(
  jobId: string,
  candidateId: string,
): Promise<InviteState> {
  if (!UUID_RE.test(jobId) || !UUID_RE.test(candidateId)) {
    return { error: true };
  }
  if (!hasSupabase()) {
    return { ok: true };
  }
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("invite_candidate", {
      p_job_id: jobId,
      p_candidate: candidateId,
    });
    const limit = limitFromError(error, "candidate_invite_limit");
    if (limit !== undefined) return { limit };
    if (error) {
      console.error("inviteCandidate failed", error);
      return { error: true };
    }
    return { ok: true };
  } catch (e) {
    console.error("inviteCandidate threw", e);
    return { error: true };
  }
}
