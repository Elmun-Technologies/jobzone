import { placeAliases } from "./place-aliases";
import { kmTo } from "./commute";
import { foldJobSearch } from "./search-term";
import { districtsFor, UZ_REGION_NAMES } from "./uz-districts";

/** Not a home address. Automatic points are rounded on the device to ~1 km. */
export type LocalArea = {
  region: string;
  district: string | null;
  lat: number | null;
  lng: number | null;
};

export function validUzPoint(lat: number, lng: number) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 37 &&
    lat <= 46 &&
    lng >= 55.9 &&
    lng <= 73.3
  );
}
export function areaValue(
  region: string,
  district: string | null = null,
  lat: number | null = null,
  lng: number | null = null,
): LocalArea | null {
  if (!UZ_REGION_NAMES.includes(region)) return null;
  if (district !== null && !districtsFor(region).includes(district))
    return null;
  if (lat === null && lng === null)
    return { region, district, lat: null, lng: null };
  if (lat === null || lng === null || !validUzPoint(lat, lng)) return null;
  return {
    region,
    district,
    lat: Math.round(lat * 100) / 100,
    lng: Math.round(lng * 100) / 100,
  };
}

const aliases: Record<string, string> = {
  keles: "Toshkent viloyati",
  toshkent: "Toshkent shahri",
  tashkent: "Toshkent shahri",
  tashkentcity: "Toshkent shahri",
  toshkentsh: "Toshkent shahri",
  tashkentskaya: "Toshkent viloyati",
  tashkentregion: "Toshkent viloyati",
  bukhara: "Buxoro",
  buxara: "Buxoro",
  buxarskaya: "Buxoro",
  samarkand: "Samarqand",
  samarkandskaya: "Samarqand",
  andijan: "Andijon",
  andijanregion: "Andijon",
  ferghana: "Farg'ona",
  fergana: "Farg'ona",
  navoi: "Navoiy",
  nukus: "Qoraqalpog'iston",
  karakalpakstan: "Qoraqalpog'iston",
  karakalpakistan: "Qoraqalpog'iston",
  kashkadarya: "Qashqadaryo",
  surkhandarya: "Surxondaryo",
  khorezm: "Xorazm",
  djizak: "Jizzax",
  djizax: "Jizzax",
  jizzakh: "Jizzax",
  syrdarya: "Sirdaryo",
  karshi: "Qashqadaryo",
  urgench: "Xorazm",
  termez: "Surxondaryo",
  gulistan: "Sirdaryo",
};
function nameKey(value?: string | null) {
  const raw = foldJobSearch(value ?? "")
    .trim()
    .replace(/^(?:g\.?\s+|gorod\s+)/, "")
    .replace(/\s+(?:tumani|tuman|rayon|city|oblast|respublikasi)$/, "")
    .replace(/[^a-z0-9]/g, "");
  return placeAliases.get(raw) ?? raw;
}
const regions = new Map<string, string>(Object.entries(aliases));
const districts = new Map<string, string | null>();
for (const region of UZ_REGION_NAMES) {
  regions.set(nameKey(region), region);
  if (region !== "Toshkent shahri" && region !== "Toshkent viloyati") {
    regions.set(nameKey(region) + "viloyati", region);
    regions.set(nameKey(region) + "shahri", region);
  }
  for (const name of districtsFor(region)) {
    const key = nameKey(name);
    if (key !== "ozbekiston")
      districts.set(key, districts.has(key) ? null : region);
  }
}
export function areaFromName(name?: string | null): LocalArea | null {
  const key = nameKey(name);
  const region = regions.get(key) ?? districts.get(key);
  if (!region) return null;
  const district = districtsFor(region).find((d) => nameKey(d) === key) ?? null;
  return areaValue(region, district);
}

type Place = {
  region?: string | null;
  district?: string | null;
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
};
export function localityTier(job: Place, area: LocalArea): number {
  const km =
    area.lat !== null && area.lng !== null
      ? kmTo({ lat: area.lat, lng: area.lng }, job.lat, job.lng)
      : null;
  if (km !== null && km <= 5) return 0;
  const place =
    areaFromName(job.region) ??
    areaFromName(job.district) ??
    areaFromName(job.city);
  const same = place?.region === area.region;
  const district = nameKey(job.district?.trim() || job.city);
  if (same && area.district && district && district === nameKey(area.district))
    return 1;
  if (km !== null && km <= 20) return 2;
  return same ? 3 : 4;
}
