import { areaValue, type LocalArea, validUzPoint } from "./local-area";

// HDX COD-AB (OCHA), Uzbekistan ADM2 v01. Each polygon stores a bounding box
// followed by the exterior and any holes. Pairs are longitude, latitude × 10⁴.
type Polygon = [string, string, number[], number[][]];
export type Boundaries = { polygons: Polygon[] };
function inside(ring: number[], x: number, y: number) {
  let hit = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const yi = ring[i + 1],
      yj = ring[j + 1];
    if (
      yi > y !== yj > y &&
      x < ((ring[j] - ring[i]) * (y - yi)) / (yj - yi) + ring[i]
    )
      hit = !hit;
  }
  return hit;
}
export function areaAt(
  data: Boundaries,
  lat: number,
  lng: number,
): LocalArea | null {
  if (!validUzPoint(lat, lng)) return null;
  const x = lng * 10000,
    y = lat * 10000;
  for (const [
    region,
    district,
    [west, south, east, north],
    rings,
  ] of data.polygons) {
    if (x < west || x > east || y < south || y > north) continue;
    if (
      inside(rings[0], x, y) &&
      !rings.slice(1).some((hole) => inside(hole, x, y))
    )
      return areaValue(region, district, lat, lng);
  }
  return null;
}
let boundaries: Promise<Boundaries> | undefined;
export async function locateArea(
  lat: number,
  lng: number,
): Promise<LocalArea | null> {
  if (!validUzPoint(lat, lng)) return null;
  // One same-origin static file for the entire country. No GPS in the URL.
  boundaries ??= fetch("/geo/uz-v1.json", {
    credentials: "omit",
    signal: AbortSignal.timeout(8000),
  }).then(async (response) => {
    if (!response.ok) throw Error("Boundary data unavailable");
    return (await response.json()) as Boundaries;
  });
  try {
    return areaAt(await boundaries, lat, lng);
  } catch (error) {
    boundaries = undefined;
    throw error;
  }
}
