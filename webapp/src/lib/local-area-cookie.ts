import { areaValue, type LocalArea } from "./local-area";

export const AREA_COOKIE = "yolla_area_v1";
export const AUTO_SECONDS = 30 * 60;
export type Selection = {
  mode: "auto" | "manual" | "all";
  area: LocalArea | null;
};
export const DEFAULT_SELECTION: Selection = { mode: "auto", area: null };

export function parseSelection(raw?: string): Selection {
  if (!raw || raw.length > 700) return DEFAULT_SELECTION;
  try {
    // Next may already have decoded the value.
    const value = JSON.parse(
      raw.startsWith("[") ? raw : decodeURIComponent(raw),
    );
    if (!Array.isArray(value)) return DEFAULT_SELECTION;
    const [mode, region, district, lat, lng, expires] = value;
    if (mode === "all") return { mode, area: null };
    if (mode !== "manual" && mode !== "auto") return DEFAULT_SELECTION;
    if (
      mode === "auto" &&
      (!Number.isFinite(expires) ||
        expires <= Date.now() ||
        lat == null ||
        lng == null)
    )
      return DEFAULT_SELECTION;
    const area =
      mode === "manual"
        ? areaValue(region, district)
        : areaValue(region, district, lat, lng);
    return area ? { mode, area } : DEFAULT_SELECTION;
  } catch {
    return DEFAULT_SELECTION;
  }
}
export function selectionCookie({ mode, area }: Selection) {
  const age = mode === "auto" ? (area ? AUTO_SECONDS : 0) : 180 * 86400;
  const value = areaValue(
    area?.region ?? "",
    area?.district,
    area?.lat,
    area?.lng,
  );
  const raw = encodeURIComponent(
    JSON.stringify([
      mode,
      value?.region,
      value?.district,
      value?.lat,
      value?.lng,
      Date.now() + age * 1000,
    ]),
  );
  return (
    AREA_COOKIE +
    "=" +
    raw +
    "; Path=/; SameSite=Lax; Max-Age=" +
    age +
    (location.protocol === "https:" ? "; Secure" : "")
  );
}
