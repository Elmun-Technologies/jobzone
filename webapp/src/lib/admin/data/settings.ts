import "server-only";

import type { SiteBanner } from "@/lib/data/settings";
import { isAdminUser } from "@/lib/auth/admin-role";
import { getCurrentUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import { adminReadClient } from "./shared";

/** The morning report to the admins' Telegram (0159). */
export interface DailyReportState {
  enabled: boolean;
  /** This admin's own Telegram is linked, so the report reaches them. */
  linked: boolean;
  /** How many admins get it. */
  admins: number;
  last_sent: string | null;
}

/** null: the database does not know the report yet, or could not be read. */
export async function getDailyReportState(): Promise<DailyReportState | null> {
  if (!isAdminUser(await getCurrentUser())) return null;
  try {
    const db = await createClient();
    const { data, error } = await db.rpc("admin_daily_report_state");
    if (error) console.error("admin_daily_report_state failed", error.message);
    return error ? null : (data as DailyReportState | null);
  } catch {
    return null;
  }
}

/** The banner setting for the admin form — unlike the public reader this
 *  returns the raw stored value even when disabled/empty so the form is
 *  pre-filled. `null` means the service-role read layer is unavailable. */
export async function getAdminSiteBanner(): Promise<SiteBanner | null> {
  const client = await adminReadClient();
  if (!client) return null;
  try {
    const { data } = await client
      .from("platform_settings")
      .select("value")
      .eq("key", "site_banner")
      .maybeSingle();
    const v = (data as { value?: Record<string, unknown> } | null)?.value ?? {};
    return {
      enabled: v.enabled === true,
      message: typeof v.message === "string" ? v.message : "",
      tone: v.tone === "warning" ? "warning" : "info",
    };
  } catch (e) {
    console.error("getAdminSiteBanner failed", e);
    return { enabled: false, message: "", tone: "info" };
  }
}
