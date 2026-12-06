"use server";

import { sanitizeCommute } from "@/lib/commute";
import { getOpenJobs } from "@/lib/data/jobs";
import type { Job, JobQuery } from "@/lib/data/types";

/** Fetches the next page of open jobs for the "Load more" control. */
export async function loadMoreJobs(
  query: JobQuery,
  offset: number,
): Promise<Job[]> {
  const safeOffset = Math.max(
    0,
    Math.min(Math.trunc(Number(offset) || 0), 5000),
  );
  const safeLimit = Math.max(
    1,
    Math.min(Math.trunc(Number(query?.limit) || 20), 60),
  );
  // near / radiusKm arrive from the browser: keep only a valid point and an
  // offered radius (they shape a PostgREST filter).
  const { near: _n, radiusKm: _r, ...rest } = query ?? {};
  return getOpenJobs({
    ...rest,
    ...sanitizeCommute({ near: _n, radiusKm: _r }),
    limit: safeLimit,
    offset: safeOffset,
  });
}
