import "server-only";

import { cache } from "react";

import { isAdminUser } from "@/lib/auth/admin-role";
import { getCurrentUser } from "@/lib/auth/user";
import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/visits/source";

import type {
  CalendarDay,
  Employers,
  JobInsight,
  JobInterest,
  JobSort,
  Market,
  Money,
  Overview,
  Person,
  Seekers,
  Traffic,
} from "../insights";
import type { Period } from "../period";

export const INSIGHT_PAGE = 25;

/** Every reader is a security-definer RPC that re-checks is_admin(), so the
 * session's own client is enough. `null` = it could not be read. */
async function read<T>(
  fn: string,
  args: Record<string, unknown>,
): Promise<T | null> {
  if (!hasSupabase() || !isAdminUser(await getCurrentUser())) return null;
  try {
    const db = await createClient();
    const { data, error } = await db.rpc(fn, args);
    if (error) console.error(`${fn} failed`, error.message);
    return error ? null : ((data as T) ?? null);
  } catch {
    return null;
  }
}

type Range = Pick<Period, "from" | "to">;
const range = (p: Range) => ({ p_from: p.from, p_to: p.to });
const slice = (page: number, size = INSIGHT_PAGE) => ({
  p_limit: size,
  p_offset: (Math.max(1, page) - 1) * size,
});

export const getOverview = (p: Range) =>
  read<Overview>("admin_overview", range(p));

export const getCalendar = (firstDay: string) =>
  read<CalendarDay[]>("admin_calendar", { p_month: firstDay });

export const getMoney = (p: Range, page: number, size?: number) =>
  read<Money>("admin_money", { ...range(p), ...slice(page, size) });

export const getMarket = (
  p: Range,
  region: string | null,
  trade: string | null,
) =>
  read<Market>("admin_market", {
    ...range(p),
    p_region: region,
    p_trade: trade,
  });

export const getTraffic = (p: Range, source: string | null) =>
  read<Traffic>("admin_traffic", { ...range(p), p_source: source });

export const getJobInterest = (
  p: Range,
  sort: JobSort,
  category: string | null,
  page: number,
  size?: number,
) =>
  read<JobInterest>("admin_job_interest", {
    ...range(p),
    p_sort: sort,
    p_category: isUuid(category) ? category : null,
    ...slice(page, size),
  });

export const getJobInsight = async (id: string, p: Range) =>
  isUuid(id)
    ? read<JobInsight>("admin_job_insight", { p_job: id, ...range(p) })
    : null;

export const getSeekers = (p: Range, page: number, size?: number) =>
  read<Seekers>("admin_seekers", { ...range(p), ...slice(page, size) });

export const getEmployers = (p: Range, page: number, size?: number) =>
  read<Employers>("admin_employers", { ...range(p), ...slice(page, size) });

/** Writes the export into the audit log; false = do not hand the file out. */
export async function logExport(report: string, p: Range): Promise<boolean> {
  if (!hasSupabase() || !isAdminUser(await getCurrentUser())) return false;
  try {
    const db = await createClient();
    const { error } = await db.rpc("admin_log_export", {
      p_report: report,
      ...range(p),
    });
    if (error) console.error("admin_log_export failed", error.message);
    return !error;
  } catch {
    return false;
  }
}

/** Cached per request: reading a person writes one audit line. */
export const getPerson = cache(async (id: string) =>
  isUuid(id) ? read<Person>("admin_person", { p_id: id }) : null,
);
