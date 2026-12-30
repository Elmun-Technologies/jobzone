"use server";

import { HOME_MAP_PINS } from "@/components/landing/landing-map-shared";
import { type MapBox, type MapQuery, validMapQuery } from "@/lib/map-query";
import { readLocalArea } from "@/lib/local-area-server";
import { sanitizeCommute } from "@/lib/commute";
import { getOpenJobs, readMapJobs } from "@/lib/data/jobs";
import type { Job, JobQuery } from "@/lib/data/types";

/** Fetches the next page of open jobs for the "Load more" control. */
export async function loadMoreJobs(
  query: JobQuery,
  offset: number,
  localOrder = false,
): Promise<Job[]> {
  // Keep every page reachable, including nationwide results beyond 5,000.
  // Reject nonsensical values before adding the page length to the offset.
  const start = Math.trunc(Number(offset));
  const safeOffset =
    Number.isSafeInteger(start) &&
    start >= 0 &&
    start <= Number.MAX_SAFE_INTEGER - 60
      ? start
      : 0;
  const safeLimit = Math.max(
    1,
    Math.min(Math.trunc(Number(query?.limit) || 20), 60),
  );
  // near / radiusKm arrive from the browser: keep only a valid point and an
  // offered radius (they shape a PostgREST filter).
  const { near: _n, radiusKm: _r, ...rest } = query ?? {};
  const page = {
    ...rest,
    ...sanitizeCommute({ near: _n, radiusKm: _r }),
    limit: safeLimit,
    offset: safeOffset,
  };
  // Never accept a location object from the client. Re-read the validated
  // cookie and let the same server query apply explicit filter precedence.
  return localOrder
    ? getOpenJobs(page, await readLocalArea())
    : getOpenJobs(page);
}

/** A single bounded map page, always read using the current session. */
export async function loadMoreMapJobs(
  offset: number,
  daily = false,
  scope: MapQuery = {},
) {
  if (!validMapQuery(scope)) return null;
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > Number.MAX_SAFE_INTEGER - 1000
  )
    return null;
  return readMapJobs(offset, undefined, daily === true, scope);
}

/** The newest vacancies inside the home page's map, and how many there are. */
export async function loadHomeMapJobs(bounds: MapBox) {
  if (!bounds || !validMapQuery({ bounds })) return null;
  const page = await readMapJobs(0, HOME_MAP_PINS, false, { bounds });
  return page && { jobs: page.jobs, total: page.total };
}
