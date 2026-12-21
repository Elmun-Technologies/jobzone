/**
 * Commute maths shared by the server (radius / nearest reads) and the client
 * (distance badges). The web twin of `lib/features/commute/domain/home_point.dart`
 * and `lib/features/search/domain/commute_filter.dart` — same bands, same
 * radii, same ordering, so both apps answer "how far" identically.
 */

export interface Point {
  lat: number;
  lng: number;
}

/** Grid step for the shared copy of a home point (≈550 × 420 m here). */
export const COARSE_STEP = 0.005;

/** Radius choices offered in search and on the map, in km. */
export const COMMUTE_RADII_KM = [2, 5, 10, 20] as const;

/** "Nearest" without a radius still reads only this belt around home. */
export const NEAREST_POOL_KM = 50;

export const NEAR_MAX_KM = 3;
export const MEDIUM_MAX_KM = 8;

export type CommuteBand = "near" | "medium" | "far";

export function commuteBand(km: number): CommuteBand {
  if (km <= NEAR_MAX_KM) return "near";
  if (km <= MEDIUM_MAX_KM) return "medium";
  return "far";
}

/** Snaps a point to the coarse grid (what profiles / URLs carry). */
export function coarse(p: Point): Point {
  const snap = (v: number) =>
    Number((Math.round(v / COARSE_STEP) * COARSE_STEP).toFixed(3));
  return { lat: snap(p.lat), lng: snap(p.lng) };
}

/** Great-circle distance in km. */
export function kmBetween(a: Point, b: Point): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Distance from [home] to a job, or null when either point is unknown. */
export function kmTo(
  home: Point | null | undefined,
  lat: number | null | undefined,
  lng: number | null | undefined,
): number | null {
  if (!home || lat == null || lng == null) return null;
  return kmBetween(home, { lat, lng });
}

/**
 * "3,2 km" (uz), "3,2 км" (ru), "3.2 km" (en); metres under 1 km rounded to
 * 50; whole km from 10 up, where a decimal is false precision. The unit is
 * joined by a no-break space so "4,1 km" never splits across lines.
 */
export function formatCommuteKm(km: number, locale: string): string {
  const ru = locale === "ru";
  if (km < 1) {
    const m = Math.max(50, Math.round((km * 1000) / 50) * 50);
    return `${m}\u00a0${ru ? "м" : "m"}`;
  }
  const unit = ru ? "км" : "km";
  if (km >= 10) return `${Math.round(km)}\u00a0${unit}`;
  const fixed = km.toFixed(1);
  return `${locale === "en" ? fixed : fixed.replace(".", ",")}\u00a0${unit}`;
}

/** `"41.31,69.28"` ⇄ Point — the URL form of a (coarse) home point. */
export function encodePoint(p: Point): string {
  return `${p.lat},${p.lng}`;
}

export function parsePoint(raw: string | null | undefined): Point | null {
  if (!raw) return null;
  const [a, b, ...rest] = raw.split(",");
  if (rest.length > 0) return null;
  const lat = Number(a);
  const lng = Number(b);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export interface GeoBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/** The smallest lat/lng box holding every point within [km] of [c]. */
export function boxAround(c: Point, km: number): GeoBox {
  const kmPerDegLat = 111.32;
  const dLat = km / kmPerDegLat;
  const cosLat = Math.abs(Math.cos((c.lat * Math.PI) / 180));
  const dLng = km / (kmPerDegLat * Math.max(cosLat, 0.01));
  return {
    minLat: c.lat - dLat,
    maxLat: c.lat + dLat,
    minLng: c.lng - dLng,
    maxLng: c.lng + dLng,
  };
}

export interface CommuteQuery {
  near?: Point;
  radiusKm?: number;
  sort?: string;
}

/** The box a read is narrowed to, or null when distance plays no part. */
export function commuteBox(q: CommuteQuery): GeoBox | null {
  if (!q.near) return null;
  if (q.radiusKm) return boxAround(q.near, q.radiusKm);
  if (q.sort === "nearest") return boxAround(q.near, NEAREST_POOL_KM);
  return null;
}

/**
 * The exact pass after a box read: drops what lies beyond the radius and, for
 * "nearest", orders by distance (pinless jobs last, in incoming order).
 */
export function applyCommute<
  T extends { lat: number | null; lng: number | null },
>(jobs: T[], q: CommuteQuery): T[] {
  const home = q.near;
  if (!home) return jobs;
  let out = jobs;
  if (q.radiusKm) {
    const r = q.radiusKm;
    out = out.filter((j) => (kmTo(home, j.lat, j.lng) ?? Infinity) <= r);
  }
  if (q.sort === "nearest") {
    out = out
      .map((j, i) => ({ j, i, d: kmTo(home, j.lat, j.lng) }))
      .sort((a, b) => {
        if (a.d == null && b.d == null) return a.i - b.i;
        if (a.d == null) return 1;
        if (b.d == null) return -1;
        return a.d - b.d || a.i - b.i;
      })
      .map((e) => e.j);
  }
  return out;
}

/** Yandex receives a 0.01° origin, one step coarser than the profile pin. */
export function yandexRouteUrl(from: Point, to: Point): string {
  const area = (value: number) =>
    ((Math.sign(value) * Math.round(Math.abs(value) * 100)) / 100).toFixed(2);
  return `https://yandex.uz/maps/?rtext=${area(from.lat)},${area(from.lng)}~${to.lat},${to.lng}&rtt=mt`;
}

/**
 * Normalizes untrusted radius / near input (URL params, a server-action
 * payload): a finite in-range point and one of the offered radii, or nothing.
 */
export function sanitizeCommute(raw: { near?: unknown; radiusKm?: unknown }): {
  near?: Point;
  radiusKm?: number;
} {
  const n = raw.near as Partial<Point> | string | undefined;
  const near =
    typeof n === "string"
      ? parsePoint(n)
      : n && typeof n === "object"
        ? parsePoint(`${Number(n.lat)},${Number(n.lng)}`)
        : null;
  if (!near) return {};
  const r = Number(raw.radiusKm);
  const radiusKm = (COMMUTE_RADII_KM as readonly number[]).includes(r)
    ? r
    : undefined;
  return radiusKm ? { near, radiusKm } : { near };
}
