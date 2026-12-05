"use server";

import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

export type ReportTargetType = "job" | "company" | "review";
export type ReportReason =
  | "spam"
  | "scam"
  | "misleading"
  | "discrimination"
  | "illegal"
  | "inappropriate"
  | "personal_info"
  | "other";

const REASONS: ReadonlySet<ReportReason> = new Set([
  "spam",
  "scam",
  "misleading",
  "discrimination",
  "illegal",
  "inappropriate",
  "personal_info",
  "other",
]);

const TARGETS: ReadonlySet<ReportTargetType> = new Set([
  "job",
  "company",
  "review",
]);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ReportFormState {
  error?: string;
  ok?: boolean;
}

/**
 * User-content report. Any signed-in user can file a report against a
 * job posting, company page, or review — Apple 1.2 requires this
 * in-product path. Server validates enums + UUID format so the client can only
 * submit fixed values matching `content_reports` constraints; RLS + trigger
 * enforce `reporter_id = auth.uid()`, `status = 'open'`, target existence, and
 * duplicate-open-report deduplication.
 */
export async function submitReportAction(
  _prev: ReportFormState,
  formData: FormData,
): Promise<ReportFormState> {
  const targetType = String(formData.get("targetType") ?? "").trim();
  const targetId = String(formData.get("targetId") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const details = String(formData.get("details") ?? "")
    .trim()
    .slice(0, 500);

  if (!TARGETS.has(targetType as ReportTargetType)) return { error: "invalid" };
  if (!REASONS.has(reason as ReportReason)) return { error: "invalid" };
  if (!UUID_RE.test(targetId)) return { error: "invalid" };
  if (!hasSupabase()) return { error: "unknown" };

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) return { error: "no_session" };

    const { error } = await supabase.from("content_reports").insert({
      reporter_id: user.id,
      target_type: targetType,
      target_id: targetId,
      reason,
      details: details || null,
    });
    if (error) {
      // 23505 = content_reports_open_unique_idx (user already has an open
      // report on this exact target). Acknowledge idempotently without
      // duplicating the moderation queue row.
      if (error.code === "23505") return { ok: true };
      if (error.code === "23503") return { error: "invalid" };
      console.error("submitReportAction failed", error);
      return { error: "unknown" };
    }
    return { ok: true };
  } catch (e) {
    console.error("submitReportAction threw", e);
    return { error: "unknown" };
  }
}
