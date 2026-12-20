/**
 * The raster basemap under every Leaflet map (landing showcase, /explore,
 * the location pickers). Leaflet is the fallback engine: with a Yandex Maps
 * JS key set (admin Integratsiyalar, or `NEXT_PUBLIC_YANDEX_MAPS_API_KEY` as
 * a fallback) the maps draw on Yandex instead.
 *
 * CARTO's basemaps used to serve anyone; they now answer every keyless tile
 * with an "API KEY REQUIRED" image, which blanked the maps. The default is
 * now OpenStreetMap's own tiles, which need no key; the night look is the
 * same tiles through a CSS filter (`.jz-tiles-night` in globals.css).
 *
 * A self-hosted or paid tile service can take over without a code change:
 * `NEXT_PUBLIC_MAP_TILES_URL` (and optionally `NEXT_PUBLIC_MAP_TILES_DARK_URL`
 * and `NEXT_PUBLIC_MAP_TILES_ATTRIBUTION`), as a Leaflet URL template.
 */
export type BaseTiles = {
  url: string;
  attribution: string;
  /** Leaflet layer class; set when the night look is a CSS filter. */
  className?: string;
};

export const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
export const NIGHT_FILTER_CLASS = "jz-tiles-night";

type TileEnv = {
  url?: string;
  darkUrl?: string;
  attribution?: string;
};

// Read once, statically, so Next inlines the public values at build time.
const ENV: TileEnv = {
  url: process.env.NEXT_PUBLIC_MAP_TILES_URL,
  darkUrl: process.env.NEXT_PUBLIC_MAP_TILES_DARK_URL,
  attribution: process.env.NEXT_PUBLIC_MAP_TILES_ATTRIBUTION,
};

export function baseTiles(dark: boolean, env: TileEnv = ENV): BaseTiles {
  const url = env.url?.trim() || OSM_TILES;
  const attribution = env.attribution?.trim() || OSM_ATTRIBUTION;
  const darkUrl = env.darkUrl?.trim();
  if (!dark) return { url, attribution };
  if (darkUrl) return { url: darkUrl, attribution };
  return { url, attribution, className: NIGHT_FILTER_CLASS };
}
