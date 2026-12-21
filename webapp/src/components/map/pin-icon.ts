import L from "leaflet";

import {
  clusterMarkup,
  clusterSize,
  dotPinMarkup,
  escHtml,
  pinClass,
  salaryPinMarkup,
  type PinTier,
} from "./pin-markup";

const cache = new Map<string, L.DivIcon>();

/**
 * The shared salary pill divIcon for the Leaflet engine, carrying
 * `data-job-id` for the hover-card/click delegation.
 *
 * Cached per (job, pill, tier) so the icon's identity is stable across
 * re-renders: react-leaflet replaces a marker's DOM element whenever the
 * `icon` prop changes identity, and swapping the element under the cursor
 * both flickers the pin and swallows its `mouseout` (the hover card would
 * never close).
 */
export function salaryPinIcon(
  pill: string,
  jobId: string,
  tier: PinTier,
  also: string[] = [],
): L.DivIcon {
  const key = `${jobId}|${pill}|${tier ?? ""}|${also.join(",")}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const icon = L.divIcon({
    className: "",
    html: salaryPinMarkup({
      pill: escHtml(pill),
      jobId,
      cls: pinClass(tier),
      also,
    }),
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
  cache.set(key, icon);
  return icon;
}

const dotCache = new Map<string, L.DivIcon>();

/** The no-salary dot (see `dotPinMarkup`), same `data-job-id` delegation. */
export function dotPinIcon(
  jobId: string,
  tier: PinTier,
  also: string[] = [],
): L.DivIcon {
  const key = `dot|${jobId}|${tier ?? ""}|${also.join(",")}`;
  const hit = dotCache.get(key);
  if (hit) return hit;
  const icon = L.divIcon({
    className: "",
    html: dotPinMarkup({ jobId, cls: pinClass(tier), also }),
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
  dotCache.set(key, icon);
  return icon;
}

const clusterCache = new Map<number, L.DivIcon>();

/** The ink cluster bubble with the volt count, cached per count. */
export function clusterIcon(count: number): L.DivIcon {
  const hit = clusterCache.get(count);
  if (hit) return hit;
  const icon = L.divIcon({
    className: "",
    html: clusterMarkup({ count, size: clusterSize(count) }),
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
  clusterCache.set(count, icon);
  return icon;
}
