/** Half the box, in screen px, inside which two pills would overlap. */
const FOLD_DX = 44;
const FOLD_DY = 16;

/**
 * Folds the pins for the current zoom: pills whose centres would land
 * within one pill of each other on screen fold into the best-paid one with
 * "+N", so the map never shows pills stacked half on top of each other.
 * Jobs on the same address always share a pill (one business centre reads
 * as one place); others come apart as the map zooms in. [project] maps a
 * point to screen pixels at the map's zoom (Leaflet's `CRS.latLngToPoint`),
 * so this stays pure.
 */
export function foldOverlaps<
  T extends {
    id: string;
    lat: number;
    lng: number;
    salaryMin?: number | null;
    salaryMax?: number | null;
  },
>(
  jobs: readonly T[],
  project: (lat: number, lng: number) => { x: number; y: number },
  halfWidth = FOLD_DX,
): { lead: T; also: string[] }[] {
  const pay = (j: T) => j.salaryMax ?? j.salaryMin ?? 0;
  // Best-paid first, so each fold is led by the pill worth showing.
  const order = [...jobs]
    .map((j, i) => ({ j, i }))
    .sort((a, b) => pay(b.j) - pay(a.j) || a.i - b.i);
  const folds: { lead: T; at: { x: number; y: number }; also: string[] }[] = [];
  for (const { j } of order) {
    const at = project(j.lat, j.lng);
    const host = folds.find(
      (f) =>
        Math.abs(f.at.x - at.x) < halfWidth * 2 &&
        Math.abs(f.at.y - at.y) < FOLD_DY * 2,
    );
    if (host) host.also.push(j.id);
    else folds.push({ lead: j, at, also: [] });
  }
  return folds.map(({ lead, also }) => ({ lead, also }));
}
