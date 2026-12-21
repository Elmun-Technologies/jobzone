import { kmTo, type Point } from "./commute";
import type { Job } from "./data/types";
import { localityTier, type LocalArea } from "./local-area";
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
    area?: LocalArea | null;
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
  // Rotate within each geographic band. A previous local result should
  // still lead a fresh but distant result, even on a manual refresh.
  const tiers = new Map<number, typeof items>();
  items.forEach((item, i) => {
    const tier = opts.area ? localityTier(jobs[i], opts.area) : 0;
    const bucket = tiers.get(tier) ?? [];
    bucket.push(item);
    tiers.set(tier, bucket);
  });

  const order: string[] = [];
  for (const [, bucket] of [...tiers].sort(([a], [b]) => a - b)) {
    // A band may straddle the two surfaces. Give the surface that requested
    // a refresh first choice of fresh cards within its part of this band.
    const heroSlots = Math.min(
      bucket.length,
      Math.max(0, PREVIEW - order.length),
    );
    const gridSlots = Math.min(
      bucket.length - heroSlots,
      Math.max(0, DRAW_SIZE - order.length - heroSlots),
    );
    const ranked = rankForYou(bucket, opts);
    if (!heroSlots || !gridSlots) {
      order.push(...ranked);
      continue;
    }
    const first = ranked.slice(0, refresh === "grid" ? gridSlots : heroSlots);
    const rest = rankForYou(
      bucket.filter((i) => !first.includes(i.id)),
      opts,
    );
    if (refresh === "grid")
      order.push(
        ...rest.slice(0, heroSlots),
        ...first,
        ...rest.slice(heroSlots),
      );
    else order.push(...first, ...rest);
  }
  return { seed: opts.seed, order, at: opts.nowMs };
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
