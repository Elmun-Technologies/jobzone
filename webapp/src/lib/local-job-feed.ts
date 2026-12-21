import type { JobQuery } from "./data/types";
import type { LocalArea } from "./local-area";

/** Locality is an ordering preference. Explicit geography and commute
 * controls have their own semantics. Keyword and trade filters still apply. */
export function canPreferLocal(query: JobQuery) {
  return !query.region && !query.city && !query.radiusKm;
}

export function localJobArgs(area: LocalArea) {
  return {
    p_region: area.region,
    p_district: area.district,
    p_lat: area.lat,
    p_lng: area.lng,
  };
}
