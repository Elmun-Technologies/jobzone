/**
 * "Siz uchun" — the personal, rotating feed. Pure maths, mirrored line for
 * line by `lib/features/feed/domain/for_you.dart`; both are tested on the same
 * fixtures so the two apps rank alike.
 *
 * score = 3.0·interest(category) + 2.0·proximity + 1.5·freshness
 *       + 1.0·salaryShown − 2.0·shownRecently
 *
 * The order is drawn with Gumbel-top-k (`score / T + Gumbel(seed, id)`): a new
 * seed per visit reshuffles the feed while strong matches still tend to lead;
 * the first six favor fresh employers and trades before relaxing diversity
 * for smaller pools. Jobs from the previous draw are the last fallback.
 */
export const FOR_YOU = {
  wInterest: 3.0,
  wProximity: 2.0,
  wFresh: 1.5,
  wSalary: 1.0,
  wSeen: 2.0,
  view: 1,
  save: 3,
  apply: 5,
  dismiss: -4,
  halfLifeDays: 14,
  proximityKm: 5,
  freshHours: 72,
  temperature: 1.0,
  head: 6,
  perCategoryInHead: 2,
  seenVisits: 3,
} as const;

export interface InterestEntry {
  weight: number;
  atMs: number;
}

/** [entry]'s weight decayed to [nowMs]. */
export function interestAt(entry: InterestEntry, nowMs: number): number {
  const days = (nowMs - entry.atMs) / 86_400_000;
  if (days <= 0) return entry.weight;
  return entry.weight * 0.5 ** (days / FOR_YOU.halfLifeDays);
}

/** Adds an event of [delta], decaying the old weight first. */
export function bumpInterest(
  entry: InterestEntry | undefined,
  delta: number,
  nowMs: number,
): InterestEntry {
  return {
    weight: (entry ? interestAt(entry, nowMs) : 0) + delta,
    atMs: nowMs,
  };
}

export interface ForYouItem {
  id: string;
  category?: string | null;
  companyKey?: string | null;
  /** Distance from home, or null when unknown. */
  km?: number | null;
  postedAtMs?: number | null;
  hasSalary?: boolean;
}

export function forYouScore(
  item: ForYouItem,
  interests: Record<string, InterestEntry>,
  seen: Set<string>,
  nowMs: number,
): number {
  const entry = item.category ? interests[item.category] : undefined;
  const w = entry ? interestAt(entry, nowMs) : 0;
  const interest = Math.tanh(w / 5);
  const proximity =
    item.km == null ? 0 : 1 / (1 + item.km / FOR_YOU.proximityKm);
  const ageHours =
    item.postedAtMs == null
      ? 1e9
      : Math.max(0, nowMs - item.postedAtMs) / 3_600_000;
  const fresh = Math.exp(-ageHours / FOR_YOU.freshHours);
  return (
    FOR_YOU.wInterest * interest +
    FOR_YOU.wProximity * proximity +
    FOR_YOU.wFresh * fresh +
    FOR_YOU.wSalary * (item.hasSalary ? 1 : 0) -
    FOR_YOU.wSeen * (seen.has(item.id) ? 1 : 0)
  );
}

/** FNV-1a (32-bit) of `"${seed}:${id}"` → a uniform in (0, 1). */
export function seededUniform(seed: number, id: string): number {
  let h = 0x811c9dc5;
  const s = `${seed}:${id}`;
  for (let i = 0; i < s.length; i++) {
    h = (h ^ s.charCodeAt(i)) >>> 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h + 0.5) / 4294967296;
}

/** Ids of [items] in feed order for visit [seed]. */
export function rankForYou(
  items: ForYouItem[],
  opts: {
    seed: number;
    interests: Record<string, InterestEntry>;
    seen: Set<string>;
    nowMs: number;
    /** The immediately preceding draw, not all recently seen jobs. */
    previous?: ReadonlySet<string>;
  },
): string[] {
  const ids = new Set<string>();
  const keyed = items
    .filter(({ id }) => {
      if (ids.has(id)) return false;
      ids.add(id);
      return true;
    })
    .map((it) => ({
      it,
      previous: !!opts.previous?.has(it.id),
      key:
        forYouScore(it, opts.interests, opts.seen, opts.nowMs) /
          FOR_YOU.temperature -
        Math.log(-Math.log(seededUniform(opts.seed, it.id))),
    }))
    .sort((a, b) => Number(a.previous) - Number(b.previous) || b.key - a.key);

  const head = new Set<string>();
  const companies = new Set<string>();
  const perCat = new Map<string, number>();
  // Prefer a different company, then allow repeats from the same company,
  // then the same trade. Only repeat a previous job to fill a short page.
  for (let pass = 0; pass < 4; pass++) {
    for (const { it, previous } of keyed) {
      if (head.size === FOR_YOU.head) break;
      if (head.has(it.id) || (pass < 3 && previous)) continue;
      const company = it.companyKey?.trim();
      const category = it.category?.trim();
      if (pass === 0 && company && companies.has(company)) continue;
      const n = category ? (perCat.get(category) ?? 0) : 0;
      if (pass < 2 && n >= FOR_YOU.perCategoryInHead) continue;
      head.add(it.id);
      if (company) companies.add(company);
      if (category) perCat.set(category, n + 1);
    }
  }
  for (const { it } of keyed) head.add(it.id);
  return [...head];
}
