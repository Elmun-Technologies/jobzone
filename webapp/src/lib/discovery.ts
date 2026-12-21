import { kmTo, type Point } from "./commute";
import type { Job } from "./data/types";
import { FOR_YOU, rankForYou, type InterestEntry } from "./for-you";

export const RETURN_AFTER = 30 * 60 * 1000;
export const PREVIEW = 3;
export const DRAW_SIZE = PREVIEW + FOR_YOU.head;

export type Draw = { seed: number; order: string[]; at: number };

export function eligibleJobs(
  jobs: Job[],
  excluded: ReadonlySet<string>,
  now: number,
) {
  const ids = new Set<string>();
  return jobs.filter((job) => {
    if (job.status !== "open" || ids.has(job.id) || excluded.has(job.id))
      return false;
    if (job.expiresAt && Date.parse(job.expiresAt) <= now) return false;
    ids.add(job.id);
    return true;
  });
}

export function drawJobs(
  jobs: Job[],
  home: Point | null,
  opts: {
    seed: number;
    nowMs: number;
    interests: Record<string, InterestEntry>;
    previous: Set<string>;
    seen: Set<string>;
  },
  refresh?: "hero" | "grid",
): Draw {
  const items = jobs.map((j) => ({
    id: j.id,
    companyKey: j.companyId?.trim() || j.companyName.trim().toLowerCase(),
    category: j.categoryName,
    km: kmTo(home, j.lat, j.lng),
    postedAtMs: j.postedAt ? Date.parse(j.postedAt) : null,
    hasSalary: j.salaryMin !== null || j.salaryMax !== null,
  }));
  // Put new results on the surface that requested them, even when
  // there is only one unshown job in the pool.
  if (refresh === "grid" && items.length > PREVIEW) {
    const cards = rankForYou(items, opts).slice(
      0,
      Math.min(FOR_YOU.head, items.length - PREVIEW),
    );
    const rest = rankForYou(
      items.filter((i) => !cards.includes(i.id)),
      opts,
    );
    return {
      seed: opts.seed,
      at: opts.nowMs,
      order: [...rest.slice(0, PREVIEW), ...cards, ...rest.slice(PREVIEW)],
    };
  }
  // Reserve three compact picks above the fold. Rank the remaining jobs
  // separately so the full cards also benefit from employer diversity.
  const preview = rankForYou(items, opts).slice(0, PREVIEW);
  const grid = rankForYou(
    items.filter((i) => !preview.includes(i.id)),
    opts,
  );
  return { seed: opts.seed, order: [...preview, ...grid], at: opts.nowMs };
}

/** Keep surviving cards in place after a dismissal or a return from detail. */
export function inDrawOrder(pool: Job[], draw: Draw | null) {
  if (!draw) return pool;
  const remaining = new Map(pool.map((j) => [j.id, j]));
  const ordered: Job[] = [];
  for (const id of draw.order) {
    const job = remaining.get(id);
    if (job) {
      ordered.push(job);
      remaining.delete(id);
    }
  }
  return ordered.concat([...remaining.values()]);
}
