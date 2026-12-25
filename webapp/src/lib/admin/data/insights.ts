import "server-only";

import { cache } from "react";

import { isAdminUser } from "@/lib/auth/admin-role";
import { getCurrentUser } from "@/lib/auth/user";
import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/visits/source";

import type {
  Employers,
  JobInsight,
  JobInterest,
  JobSort,
  Person,
  Seekers,
  Traffic,
} from "../insights";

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

const slice = (page: number) => ({
  p_limit: INSIGHT_PAGE,
  p_offset: (Math.max(1, page) - 1) * INSIGHT_PAGE,
});

export const getTraffic = (days: number, source: string | null) =>
  read<Traffic>("admin_traffic", { p_days: days, p_source: source });

export const getJobInterest = (
  days: number,
  sort: JobSort,
  category: string | null,
  page: number,
) =>
  read<JobInterest>("admin_job_interest", {
    p_days: days,
    p_sort: sort,
    p_category: isUuid(category) ? category : null,
    ...slice(page),
  });

export const getJobInsight = async (id: string, days: number) =>
  isUuid(id)
    ? read<JobInsight>("admin_job_insight", { p_job: id, p_days: days })
    : null;

export const getSeekers = (days: number, page: number) =>
  read<Seekers>("admin_seekers", { p_days: days, ...slice(page) });

export const getEmployers = (days: number, page: number) =>
  read<Employers>("admin_employers", { p_days: days, ...slice(page) });

/** Cached per request: reading a person writes one audit line. */
export const getPerson = cache(async (id: string) =>
  isUuid(id) ? read<Person>("admin_person", { p_id: id }) : null,
);
