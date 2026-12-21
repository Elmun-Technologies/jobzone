import { parsePoint } from "@/lib/commute";
import type { LatLng } from "@/lib/geo";
import { type LocalArea, validUzPoint } from "@/lib/local-area";
import { cityLatLng } from "@/lib/uz-geo";

export type Camera = { to: LatLng; zoom: number };

/** A local area is only a camera hint. It is never a distance origin. */
export function areaCamera(area: LocalArea | null): Camera | null {
  if (!area) return null;
  const { lat, lng, district, region } = area;
  if (lat != null && lng != null && validUzPoint(lat, lng)) {
    return { to: { lat, lng }, zoom: 13 };
  }
  const to = cityLatLng(district) ?? cityLatLng(region);
  return to ? { to, zoom: 11 } : null;
}

/** Snapshot the entry link without writing any location back into the URL.
 * Filter links and #near should retain the existing home/default view. */
export function exploreEntry({
  search,
  hash,
}: Pick<Location, "search" | "hash">) {
  const params = new URLSearchParams(search);
  const lat = params.get("lat")?.trim();
  const lng = params.get("lng")?.trim();
  const point =
    (lat && lng ? parsePoint(`${lat},${lng}`) : null) ??
    parsePoint(params.get("near"));
  const place =
    cityLatLng(params.get("district")) ??
    cityLatLng(params.get("city")) ??
    cityLatLng(params.get("region"));
  const to = point ?? place;
  const zoom = Number(params.get("zoom"));
  const target: Camera | null = to
    ? {
        to,
        zoom:
          Number.isInteger(zoom) && zoom >= 1 && zoom <= 18
            ? zoom
            : point
              ? 13
              : 11,
      }
    : null;
  const explicit =
    !!hash ||
    [...params].some(
      ([key, value]) =>
        value.trim() && !/^(pay$|utm_|gclid$|fbclid$)/i.test(key),
    );
  return { target, explicit };
}
