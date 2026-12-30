import { areaCamera, type Camera } from "@/components/map/explore-camera";
import { boxAround, coarse, type Point } from "@/lib/commute";
import type { LocalArea } from "@/lib/local-area";
import { cameraBox, type MapBox } from "@/lib/map-query";

/** Where most vacancies are, for a visitor we know nothing about. */
export const DEFAULT_CAMERA: Camera = {
  to: { lat: 41.3111, lng: 69.2797 },
  zoom: 12,
};

/** Pins read for the home map; the count beside them is the full one. */
export const HOME_MAP_PINS = 400;

export interface HomeMapView {
  camera: Camera;
  /** What the pins are read for. */
  bounds: MapBox;
  /** The same place, further out, for when the first look finds too little. */
  wider: MapBox;
  /** The device's own position, never a guess: "you are here" on somebody
   * else's street is worse than no dot. */
  you: Point | null;
}

function around(p: Point, km: number): MapBox {
  // The centre may be somebody's home: only a coarse copy leaves the browser.
  const box = boxAround(coarse(p), km);
  return cameraBox(box.minLat, box.minLng, box.maxLat, box.maxLng);
}

/** The home page's map opens around the seeker's home, else their area,
 * else Tashkent. */
export function homeMapView(
  home: Point | null,
  area: LocalArea | null,
): HomeMapView {
  const camera = home
    ? { to: home, zoom: 13 }
    : (areaCamera(area) ?? DEFAULT_CAMERA);
  const { lat, lng } = area ?? {};
  return {
    camera,
    bounds: around(camera.to, camera.zoom >= 13 ? 10 : 25),
    wider: around(camera.to, 60),
    you: !home && lat != null && lng != null ? { lat, lng } : null,
  };
}
