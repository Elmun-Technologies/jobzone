/**
 * The hero's second figure, next to the open-vacancy total.
 *
 * "+N added in the last 24 hours" is the liveliest proof a job site can show,
 * but only while it says something the total does not. When nearly every
 * open vacancy is from today — the import catching up, launch week — the two
 * numbers read the same ("2 011" and "+2 011") and the second looks made up.
 * Then, or when the 24-hour count is not available (a failed read comes back
 * as 0), the hero shows another real figure from the feed: how many
 * companies are hiring, or failing that how many regions have a vacancy.
 */
export type FreshStat =
  | { kind: "today"; value: number }
  | { kind: "companies"; value: number }
  | { kind: "regions"; value: number };

/** Share of the total above which "added today" stops being news. */
export const TODAY_SHARE_LIMIT = 0.9;

export function pickFreshStat({
  total,
  today,
  hiringCompanies,
  activeRegions,
}: {
  total: number;
  today: number;
  hiringCompanies: number;
  activeRegions: number;
}): FreshStat | null {
  if (today > 0 && total > 0 && today < total * TODAY_SHARE_LIMIT) {
    return { kind: "today", value: today };
  }
  if (hiringCompanies > 0) return { kind: "companies", value: hiringCompanies };
  if (activeRegions > 0) return { kind: "regions", value: activeRegions };
  return null;
}
