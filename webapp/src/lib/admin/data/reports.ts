import "server-only";

import { createClient } from "@/lib/supabase/server";
import { AUTO_REPORTER, autoFlagCodes, autoFlagText } from "../auto-flags";
import type { AdminList } from "../types";
import { adminReadClient, pageRange, toPage } from "./shared";

export interface AdminReportRow {
  id: number;
  targetType: "job" | "company" | "review";
  targetId: string;
  reason: string;
  details: string | null;
  reporterName: string;
  /** Filed by the automatic scam check (0106), not by a person. */
  automatic: boolean;
  revision?: string;
  status: string;
  adminNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export async function getAdminReports(
  filter: "open" | "all",
  page: number,
): Promise<AdminList<AdminReportRow>> {
  const client = await adminReadClient();
  if (!client) return null;
  try {
    const { from, to } = pageRange(page);
    let q = client
      .from("content_reports")
      .select(
        "id, target_type, target_id, reason, details, status, admin_note, created_at, resolved_at, reporter_id, reporter:profiles!content_reports_reporter_id_fkey(full_name)",
      )
      .order("created_at", { ascending: false })
      .range(from, to);
    if (filter === "open") q = q.eq("status", "open");
    const { data, error } = await q;
    if (error) throw error;
    const ids = (data ?? [])
      .filter((r) => r.reporter_id == null && r.status === "open")
      .map((r) => r.id);
    const revisions = new Map<number, string>();
    if (ids.length) {
      // pending_publications checks the reviewer’s JWT in public.is_admin().
      const reviewer = await createClient();
      const pending = await reviewer
        .from("pending_publications")
        .select("*")
        .in("report_id", ids);
      if (pending.error) throw pending.error;
      for (const { report_id, ...row } of pending.data ?? [])
        revisions.set(
          Number(report_id),
          Object.values(row)
            .filter((v) => v !== null)
            .map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v)))
            .join("\n"),
        );
    }
    return toPage(
      (data ?? []).map((row) => {
        const r = row as Record<string, unknown>;
        const reporter = (r.reporter as { full_name?: unknown } | null)
          ?.full_name;
        const details = r.details ? String(r.details) : null;
        const codes = autoFlagCodes(details, r.reporter_id != null);
        return {
          id: Number(r.id),
          targetType: String(r.target_type) as AdminReportRow["targetType"],
          targetId: String(r.target_id),
          reason: String(r.reason),
          details: codes ? autoFlagText(codes) : details,
          reporterName: codes ? AUTO_REPORTER : String(reporter ?? "—"),
          automatic: codes !== null,
          revision: revisions.get(Number(r.id)),
          status: String(r.status),
          adminNote: r.admin_note ? String(r.admin_note) : null,
          createdAt: String(r.created_at ?? ""),
          resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
        };
      }),
    );
  } catch (e) {
    console.error("getAdminReports failed", e);
    return { rows: [], hasNext: false };
  }
}
