"use server";

import { revalidatePath, revalidateTag } from "next/cache";

import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_STATUSES = new Set(["reviewed", "dismissed", "action_taken"]);

/**
 * Resolve a content report (admin RPC — audited server-side by
 * `admin_resolve_report()` which admin_audit()'s every transition).
 */
export async function resolveReport(
  reportId: number,
  status: "reviewed" | "dismissed" | "action_taken",
  note?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!Number.isInteger(reportId) || reportId <= 0) {
    return { ok: false, error: "Invalid report id" };
  }
  if (!ALLOWED_STATUSES.has(status)) {
    return { ok: false, error: "Invalid status" };
  }
  if (!hasSupabase()) {
    return { ok: false, error: "Supabase is not configured" };
  }
  try {
    const supabase = await createClient();
    const trimmedNote = note?.trim().slice(0, 1000) || null;
    const { error } = await supabase.rpc("admin_resolve_report", {
      p_report: reportId,
      p_status: status,
      p_note: trimmedNote,
    });
    if (error) return { ok: false, error: error.message };
    // Refresh every localized admin reports queue route after resolution.
    revalidatePath("/[locale]/admin/reports", "page");
    revalidatePath("/uz/admin/reports");
    revalidatePath("/ru/admin/reports");
    revalidatePath("/en/admin/reports");
    return { ok: true };
  } catch (e) {
    console.error("resolveReport failed", e);
    return { ok: false, error: "Failed to resolve report" };
  }
}

export async function approveJobRevision(id: number) {
  if (!Number.isSafeInteger(id) || id < 1 || !hasSupabase())
    return { ok: false };
  const db = await createClient();
  const { error } = await db.rpc("approve_job_revision", { p_report: id });
  if (!error) {
    revalidatePath("/[locale]/admin/reports", "page");
    revalidatePath("/[locale]/jobs", "page");
    revalidateTag("jobs", "max");
  }
  return { ok: !error };
}
