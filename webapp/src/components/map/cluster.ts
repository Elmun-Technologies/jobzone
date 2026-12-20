/** Cell size in screen px: pins closer than about this fold into a cluster. */
export const CLUSTER_CELL_PX = 64;
/** From this zoom on nothing clusters (only same-address pins still fold). */
export const CLUSTER_MAX_ZOOM = 16;

export type ClusterGroup<T> = {
  /** Stable enough for a React key: the first member's id and the size. */
  key: string;
  lat: number;
  lng: number;
  members: T[];
};

/**
 * Grid clustering for the Leaflet/OSM map (the Yandex engine uses its own
 * clusterer). Points are bucketed into [cellPx] squares in screen space at
 * the current zoom; a bucket with one point stays a pin, bigger ones become
 * a cluster at their members' mean position. A dense spot that straddles a
 * cell border would otherwise read as two touching bubbles, so neighbouring
 * buckets whose centres are within one cell merge into the bigger one.
 *
 * [project] maps a point to screen pixels at the map's zoom (Leaflet's
 * `CRS.latLngToPoint`), so this stays pure and testable.
 */
export function gridCluster<T extends { id: string; lat: number; lng: number }>(
  points: readonly T[],
  project: (lat: number, lng: number) => { x: number; y: number },
  cellPx: number = CLUSTER_CELL_PX,
): { clusters: ClusterGroup<T>[]; singles: T[] } {
  type Bucket = {
    cx: number;
    cy: number;
    members: T[];
    sx: number;
    sy: number;
    merged: boolean;
  };
  const buckets = new Map<string, Bucket>();
  for (const p of points) {
    const at = project(p.lat, p.lng);
    const cx = Math.floor(at.x / cellPx);
    const cy = Math.floor(at.y / cellPx);
    const k = `${cx}:${cy}`;
    let b = buckets.get(k);
    if (!b) {
      b = { cx, cy, members: [], sx: 0, sy: 0, merged: false };
      buckets.set(k, b);
    }
    b.members.push(p);
    b.sx += at.x;
    b.sy += at.y;
  }

  // Biggest first, so a small neighbour joins a big cluster, not the other
  // way round. Ties keep the input order (Map iteration order).
  const order = [...buckets.values()].sort(
    (a, b) => b.members.length - a.members.length,
  );
  for (const b of order) {
    if (b.merged) continue;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dy === 0) continue;
        const n = buckets.get(`${b.cx + dx}:${b.cy + dy}`);
        if (!n || n.merged || n === b) continue;
        const bx = b.sx / b.members.length;
        const by = b.sy / b.members.length;
        const nx = n.sx / n.members.length;
        const ny = n.sy / n.members.length;
        if (Math.hypot(bx - nx, by - ny) < cellPx) {
          b.members.push(...n.members);
          b.sx += n.sx;
          b.sy += n.sy;
          n.merged = true;
        }
      }
    }
  }

  const clusters: ClusterGroup<T>[] = [];
  const singles: T[] = [];
  for (const b of order) {
    if (b.merged) continue;
    if (b.members.length === 1) {
      singles.push(b.members[0]);
      continue;
    }
    let lat = 0;
    let lng = 0;
    for (const m of b.members) {
      lat += m.lat;
      lng += m.lng;
    }
    clusters.push({
      key: `${b.members[0].id}:${b.members.length}`,
      lat: lat / b.members.length,
      lng: lng / b.members.length,
      members: b.members,
    });
  }
  return { clusters, singles };
}

/**
 * The bounding box of [points] as [[south, west], [north, east]], or null
 * when they all share one spot (a zoom-to-fit would then go to max zoom).
 */
export function boundsOf(
  points: readonly { lat: number; lng: number }[],
): [[number, number], [number, number]] | null {
  if (points.length === 0) return null;
  let s = Infinity;
  let w = Infinity;
  let n = -Infinity;
  let e = -Infinity;
  for (const p of points) {
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
    w = Math.min(w, p.lng);
    e = Math.max(e, p.lng);
  }
  if (n - s < 1e-6 && e - w < 1e-6) return null;
  return [
    [s, w],
    [n, e],
  ];
}
