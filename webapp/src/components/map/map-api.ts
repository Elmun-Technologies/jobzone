import type { LatLng } from "@/lib/geo";

/**
 * The camera handle both map engines hand to /explore once they exist, so
 * zoom buttons, "near me", home framing, the selected card and a cluster
 * click drive either engine the same way.
 */
export type MapApi = {
  bounds?: () => import("@/lib/map-query").MapBox;
  zoomBy: (delta: number) => void;
  /** Glide to [p]; with [zoom], also change the zoom. */
  panTo: (p: LatLng, zoom?: number) => void;
  /** Frame [[south, west], [north, east]] (a cluster's members). */
  fitBounds: (bounds: [[number, number], [number, number]]) => void;
};
