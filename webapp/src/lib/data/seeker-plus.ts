import "server-only";

import {
  readBroadcastQuota,
  readWorkerVerification,
  type BroadcastQuota,
  type CollectionKey,
  type WorkerVerification,
} from "@/lib/seeker-plus";
import { createClient } from "@/lib/supabase/server";

import { toJob } from "./mappers";
import { hasSupabase } from "./supabase-env";
import type { Job } from "./types";

/**
 * Open vacancies of one premium collection (0119 `premium_collection_jobs`),
 * read from job_feed in the database's order. Null when the plan does not
 * include collections: the page then shows the locked card.
 */
export async function getCollectionJobs(
  key: CollectionKey,
): Promise<Job[] | null> {
  if (!hasSupabase()) return [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("premium_collection_jobs", {
      p_key: key,
      p_limit: 40,
    });
    if (error) {
      if (error.message.includes("entitlement_required")) return null;
      console.error("getCollectionJobs failed", error.message);
      return [];
    }
    const ids = ((data ?? []) as unknown[])
      .map((r) =>
        typeof r === "string"
          ? r
          : String((r as Record<string, unknown>)?.premium_collection_jobs),
      )
      .filter(Boolean);
    if (ids.length === 0) return [];
    const { data: rows, error: rowsError } = await supabase
      .from("job_feed")
      .select("*")
      .eq("status", "open")
      .in("id", ids);
    if (rowsError) throw rowsError;
    const byId = new Map((rows ?? []).map((r) => [String(r.id), toJob(r)]));
    return ids.map((id) => byId.get(id)).filter((j): j is Job => !!j);
  } catch (e) {
    console.error("getCollectionJobs failed", e);
    return [];
  }
}

/** This month's résumé broadcasts (0119 `my_resume_broadcast_quota`). */
export async function getBroadcastQuota(): Promise<BroadcastQuota> {
  if (!hasSupabase()) return readBroadcastQuota(null);
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("my_resume_broadcast_quota");
    if (error) throw error;
    return readBroadcastQuota(data);
  } catch (e) {
    console.error("getBroadcastQuota failed", e);
    return readBroadcastQuota(null);
  }
}

/** The caller's verification request (0119 `my_worker_verification`). */
export async function getMyVerification(): Promise<WorkerVerification> {
  if (!hasSupabase()) return readWorkerVerification(null);
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("my_worker_verification");
    if (error) throw error;
    return readWorkerVerification(data);
  } catch (e) {
    console.error("getMyVerification failed", e);
    return readWorkerVerification(null);
  }
}
