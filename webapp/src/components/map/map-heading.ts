/**
 * What the /explore list heading says. The map loads an initial batch of
 * vacancies while more may be open, and its filters run over the ones it
 * holds, so the heading must not pass the loaded count off as the total:
 *
 * - no filter: the true open total, plus "N on the map" when the map holds
 *   fewer;
 * - a filter on: the matches, plus "of N on the map" when the map holds
 *   fewer than are open (the matches are counted among those).
 */
export function mapHeading(v: {
  /** Open vacancies in all (the server's exact count). */
  total: number;
  /** Vacancies the map holds. */
  onMap: number;
  /** Vacancies left after the filters. */
  shown: number;
  filtered: boolean;
}): { count: number; onMap: number | null; among: number | null } {
  const truncated = v.total > v.onMap;
  if (!v.filtered) {
    return {
      count: Math.max(v.total, v.onMap),
      onMap: truncated ? v.onMap : null,
      among: null,
    };
  }
  return { count: v.shown, onMap: null, among: truncated ? v.onMap : null };
}

/** How many list cards render at first and per "Show more". */
export const LIST_PAGE = 50;

/**
 * The cards to render: the first [limit] of [jobs], plus [selectedId] when
 * the selected vacancy sits further down — a pin click must always find its
 * card, without rendering two thousand of them.
 */
export function visibleCards<T extends { id: string }>(
  jobs: readonly T[],
  limit: number,
  selectedId: string | null,
): T[] {
  const head = jobs.slice(0, limit);
  if (!selectedId || head.some((j) => j.id === selectedId)) return head;
  const hit = jobs.find((j) => j.id === selectedId);
  return hit ? [...head, hit] : head;
}
