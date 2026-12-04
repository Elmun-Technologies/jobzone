"use server";

import { getOpenJobs } from "@/lib/data/jobs";
import type { Job, JobQuery } from "@/lib/data/types";

/** Fetches the next page of open jobs for the "Load more" control. */
export async function loadMoreJobs(
  query: JobQuery,
  offset: number,
): Promise<Job[]> {
  const safeOffset = Math.max(0, Math.min(Math.trunc(Number(offset) || 0), 5000));
  const safeLimit = Math.max(
    1,
    Math.min(Math.trunc(Number(query?.limit) || 20), 60),
  );
  return getOpenJobs({ ...query, limit: safeLimit, offset: safeOffset });
}
