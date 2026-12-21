import { withoutApostrophes } from "@/lib/search-term";

/**
 * Every way a stored country can say "Uzbekistan": the English name the
 * import writes, the Uzbek one in Latin (with any apostrophe) and Cyrillic,
 * the Russian one, and the ISO code. Compared after `withoutApostrophes`
 * (lower case, no apostrophes).
 */
const HOME_COUNTRIES = new Set([
  "uzbekistan",
  "ozbekiston",
  "uzbekiston",
  "узбекистан",
  "ўзбекистон",
  "узбекистон",
  "uz",
  "uzb",
]);

/** True when [country] names Uzbekistan in any of its usual spellings. */
export function isHomeCountry(country: string | null | undefined): boolean {
  if (!country) return false;
  return HOME_COUNTRIES.has(
    withoutApostrophes(country).replace(/\s+/g, " ").trim(),
  );
}

/**
 * Separators an imported city sometimes keeps at its ends ("· Sergeli",
 * "Chilonzor,"), stripped so the joined line never starts or ends with one.
 */
const EDGE_SEPARATORS = /^[\s·•,;|/–—-]+|[\s·•,;|/–—-]+$/g;

function clean(part: string | null | undefined): string {
  return (part ?? "").replace(EDGE_SEPARATORS, "").replace(/\s+/g, " ");
}

/**
 * The place line a job card and a job page show: "Sergeli", or
 * "Moskva, Rossiya" for work abroad.
 *
 * - The country is left out when it is Uzbekistan — every vacancy is here
 *   unless it says otherwise, so ", Uzbekistan" only made the line longer.
 *   A city that already ends in the home country ("Sergeli, Oʻzbekiston")
 *   loses that tail too.
 * - Separators appear only between parts that are present: no leading "·" or
 *   ", " when the city is missing.
 * - A country repeated as the city ("Qozogʻiston, Qozogʻiston") is shown
 *   once.
 */
export function formatJobLocation(
  city: string | null | undefined,
  country: string | null | undefined,
): string {
  let place = clean(city);
  // "Sergeli, Uzbekistan" typed into the city field itself.
  const comma = place.lastIndexOf(",");
  if (comma >= 0 && isHomeCountry(place.slice(comma + 1))) {
    place = clean(place.slice(0, comma));
  }
  if (isHomeCountry(place)) place = "";
  const land = isHomeCountry(country) ? "" : clean(country);
  if (place && land && withoutApostrophes(place) === withoutApostrophes(land))
    return place;
  return [place, land].filter(Boolean).join(", ");
}
