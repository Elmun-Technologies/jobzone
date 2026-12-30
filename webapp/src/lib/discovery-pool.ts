import { boxAround, coarse, type GeoBox, type Point } from "./commute";
import { JOB_CARD_COLUMNS } from "./data/job-card-columns";
import { toJob } from "./data/mappers";
import type { Job } from "./data/types";
import { interestAt, type InterestEntry } from "./for-you";
import { REGULAR_PAY_FILTER } from "./job-pay";
import type { LocalArea } from "./local-area";

/**
 * What a visit may show beyond the newest vacancies. The newest two dozen
 * are often one region's evening batch, so ranking only those gave every
 * visitor the same few jobs. These slices are cut at a random place in the
 * whole open feed, anew on each visit. The Dart twin is
 * `lib/features/feed/domain/feed_slices.dart`.
 */
export interface FeedSlice {
  limit: number;
  /** Only vacancies posted within this many days. */
  days?: number;
  category?: string;
  region?: string;
  box?: GeoBox;
}

export const SLICE = {
  wide: 40,
  week: 40,
  weekDays: 7,
  trade: 15,
  trades: 2,
  near: 25,
  nearKm: 5,
} as const;

/** The trades this person opens, saves and applies to most, best first. */
export function leadingTrades(
  interests: Record<string, InterestEntry>,
  nowMs: number,
): string[] {
  return Object.entries(interests)
    .map(([name, entry]) => ({ name, weight: interestAt(entry, nowMs) }))
    .filter(({ weight }) => weight > 0.5)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, SLICE.trades)
    .map(({ name }) => name);
}

export function feedSlices({
  area,
  home,
  interests,
  nowMs,
}: {
  area: LocalArea | null;
  home: Point | null;
  interests: Record<string, InterestEntry>;
  nowMs: number;
}): FeedSlice[] {
  const region = area?.region;
  // Neither the home pin nor a device fix leaves the browser exactly.
  const near =
    home ??
    (area?.lat != null && area.lng != null
      ? { lat: area.lat, lng: area.lng }
      : null);
  return [
    { limit: SLICE.week, days: SLICE.weekDays, region },
    { limit: SLICE.wide, region },
    ...leadingTrades(interests, nowMs).map((category) => ({
      limit: SLICE.trade,
      category,
      region,
    })),
    ...(near
      ? [{ limit: SLICE.near, box: boxAround(coarse(near), SLICE.nearKm) }]
      : []),
  ];
}

/**
 * Vacancy ids are random, so a run of them from a random id is a fair sample
 * without any help from the database. Read towards the longer side, so a cut
 * near either end still finds enough rows.
 */
export function randomCut(random: () => number = Math.random) {
  const head = Math.floor(random() * 0x100000000)
    .toString(16)
    .padStart(8, "0");
  return { from: `${head}-0000-4000-8000-000000000000`, up: head[0] < "8" };
}

type Db = ReturnType<typeof import("@/lib/supabase/client").createClient>;

async function readSlice(
  db: Db,
  slice: FeedSlice,
  nowMs: number,
): Promise<Job[]> {
  const { from, up } = randomCut();
  let req = db
    .from("job_feed")
    .select(JOB_CARD_COLUMNS)
    .eq("status", "open")
    .or(REGULAR_PAY_FILTER);
  req = up ? req.gte("id", from) : req.lte("id", from);
  if (slice.region) req = req.eq("region", slice.region);
  if (slice.category) req = req.eq("category_name", slice.category);
  if (slice.days)
    req = req.gte(
      "posted_at",
      new Date(nowMs - slice.days * 86_400_000).toISOString(),
    );
  if (slice.box)
    req = req
      .gte("lat", slice.box.minLat)
      .lte("lat", slice.box.maxLat)
      .gte("lng", slice.box.minLng)
      .lte("lng", slice.box.maxLng);
  const { data, error } = await req
    .order("id", { ascending: up })
    .limit(slice.limit);
  return error || !Array.isArray(data)
    ? []
    : (data as unknown as Record<string, unknown>[]).map(toJob);
}

/** The first draw waits no longer than this for the wider choice. */
const PATIENCE_MS = 2500;

/** Best effort: a slow or failed slice only makes the choice narrower. */
export async function readSlices(
  slices: FeedSlice[],
  nowMs: number,
  patience = PATIENCE_MS,
): Promise<Job[]> {
  const { createClient } = await import("@/lib/supabase/client");
  const db = createClient();
  const late = new Promise<Job[]>((resolve) =>
    setTimeout(() => resolve([]), patience),
  );
  const parts = await Promise.all(
    slices.map((slice) =>
      Promise.race([readSlice(db, slice, nowMs).catch(() => []), late]),
    ),
  );
  return parts.flat();
}
