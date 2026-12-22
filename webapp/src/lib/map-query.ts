/** A user-selected camera rectangle. Never send a device or home point. */
export type MapBox = [south: number, west: number, north: number, east: number];
export type MapQuery = {
  q?: string;
  bounds?: MapBox;
  jobType?: string;
  category?: string;
  company?: string;
  salary?: boolean;
  schedule?: boolean;
};
export function validMapQuery(v: MapQuery): boolean {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  if (
    [v.q, v.jobType, v.company, v.category].some(
      (x) => x !== undefined && (typeof x !== "string" || x.length > 240),
    )
  )
    return false;
  if (
    [v.salary, v.schedule].some(
      (x) => x !== undefined && typeof x !== "boolean",
    )
  )
    return false;
  const b = v.bounds;
  if (b === undefined) return true;
  if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite))
    return false;
  const [s, w, n, e] = b;
  return -90 <= s && s < n && n <= 90 && -180 <= w && w < e && e <= 180;
}
export function cameraBox(s: number, w: number, n: number, e: number): MapBox {
  // Round outwards at about a street block. Include points at the edge.
  return [
    Math.max(-90, Math.floor(s * 1000) / 1000),
    Math.max(-180, Math.floor(w * 1000) / 1000),
    Math.min(90, Math.ceil(n * 1000) / 1000),
    Math.min(180, Math.ceil(e * 1000) / 1000),
  ];
}
