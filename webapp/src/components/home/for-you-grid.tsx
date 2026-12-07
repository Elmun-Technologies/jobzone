"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";

import { JobCard } from "@/components/jobs/job-card";
import { kmTo, type Point } from "@/lib/commute";
import type { Job } from "@/lib/data/types";
import { FOR_YOU, rankForYou } from "@/lib/for-you";
import { useHomePoint } from "@/lib/home-point";
import { readInterests, readSeen, visitSeed, writeSeen } from "@/lib/interests";

const SHOWN = 6;

const noSubscribe = () => () => {};

/** Ranks [jobs] for visit [seed]: interest, distance, freshness, salary. */
function rankJobs(jobs: Job[], seed: number, home: Point | null): Job[] {
  const ids = rankForYou(
    jobs.map((j) => ({
      id: j.id,
      category: j.categoryName,
      km: kmTo(home, j.lat, j.lng),
      postedAtMs: j.postedAt ? Date.parse(j.postedAt) : null,
      hasSalary: j.salaryMin != null || j.salaryMax != null,
    })),
    {
      seed,
      // Read once per ranking, not watched: a save mid-visit must not
      // reshuffle the grid under the seeker's cursor. It counts next visit.
      interests: readInterests(),
      seen: readSeen(seed),
      nowMs: Date.now(),
    },
  );
  const byId = new Map(jobs.map((j) => [j.id, j]));
  return ids.map((id) => byId.get(id)!).filter(Boolean);
}

/**
 * "Siz uchun" on the home page. The server paints the newest vacancies (what
 * a crawler and a first paint get); in the browser the same pool is re-ranked
 * for this visitor — by the trades they open, save and apply to, distance
 * from their home point, freshness and a shown salary — and reshuffled per
 * visit, with what the last visits led with pushed down. The twin of the
 * app's home "Siz uchun" carousel; the maths is `lib/for-you.ts`.
 */
export function ForYouGrid({ jobs }: { jobs: Job[] }) {
  // null on the server and during hydration, the visit number after.
  const seed = useSyncExternalStore(noSubscribe, visitSeed, () => null);
  const { point } = useHomePoint();

  const shown = useMemo(
    () => (seed == null ? jobs : rankJobs(jobs, seed, point)).slice(0, SHOWN),
    [jobs, seed, point],
  );
  const headKey = shown.map((j) => j.id).join(",");

  useEffect(() => {
    if (seed == null) return;
    writeSeen(seed, headKey.split(",").slice(0, FOR_YOU.head));
  }, [seed, headKey]);

  return (
    <ul
      // A new order fades in rather than jumping: the grid re-mounts when
      // the personal ranking replaces the server's newest-first one.
      key={seed == null ? "server" : headKey}
      className="mx-auto mt-8 grid w-full max-w-7xl grid-cols-1 gap-2 sm:gap-3 md:grid-cols-2 lg:grid-cols-3"
    >
      {shown.map((job, i) => (
        <li
          key={job.id}
          className={seed == null ? undefined : "rise-in"}
          style={seed == null ? undefined : { animationDelay: `${i * 40}ms` }}
        >
          <JobCard job={job} />
        </li>
      ))}
    </ul>
  );
}
