import { PLACE_NAMES } from "@/lib/place-label";
import { slugify } from "@/lib/slug";
import {
  regionMatchValues,
  UZ_DISTRICTS,
  UZ_REGION_NAMES,
} from "@/lib/uz-districts";

/** What the sitemap needs to know about one open vacancy. */
export interface PlacedJob {
  postedAt: string | null;
  categoryName: string | null;
  city: string | null;
  region: string | null;
  district: string | null;
  /** "day" vacancies live in their own section and are not on landings. */
  salaryPeriod?: string | null;
}

/** One `/ish/[category]/[place]` page: how much is on it and how fresh. */
export interface LandingPlace {
  count: number;
  lastmod: string | null;
}

/**
 * A trade × place page is worth a search engine's time from this many open
 * vacancies on. Below it the page is one or two cards under a shared text:
 * it opens for people but is noindex and stays out of the sitemap. The
 * vacancies themselves are indexed on their own pages either way.
 */
export const MIN_LANDING_JOBS = 3;

// Every place string a region page counts (the region, its bare name, its
// districts) → that region. Built once; the same rule as regionMatchValues.
const REGION_OF = new Map<string, string>();
for (const region of UZ_REGION_NAMES) {
  for (const value of regionMatchValues(region)) {
    if (!REGION_OF.has(value)) REGION_OF.set(value, region);
  }
}

/** The viloyat a vacancy sits in, by the same rule the region pages count it. */
export function regionOfJob(job: PlacedJob): string | null {
  for (const value of [job.region, job.district, job.city]) {
    if (value && REGION_OF.has(value)) return REGION_OF.get(value)!;
  }
  return null;
}

// Real places, by slug: viloyats first, then towns and districts. What an
// advert calls its "city" may be a landmark ("Gorgaz chorrahasi"); those are
// not in here and get no page of their own.
const KNOWN_PLACES = new Map<string, string>();
for (const name of [
  ...UZ_REGION_NAMES,
  ...Object.keys(PLACE_NAMES),
  ...Object.values(UZ_DISTRICTS).flat(),
]) {
  const slug = slugify(name);
  if (!KNOWN_PLACES.has(slug)) KNOWN_PLACES.set(slug, name);
}

// Slugs once kept the apostrophe as a dash ("farg-ona"), and search engines
// still hold those addresses.
const WITHOUT_DASHES = new Map(
  [...KNOWN_PLACES.keys()].map((slug) => [slug.replaceAll("-", ""), slug]),
);

// Other spellings (Russian, English, Cyrillic run through slugify) → the slug
// of the one page for that place. "Toshkent" means the capital.
const SPELLINGS: Record<string, string> = {
  toshkent: "toshkent-shahri",
  tashkent: "toshkent-shahri",
  samarkand: "samarqand",
  buhara: "buxoro",
  buhoro: "buxoro",
  bukhara: "buxoro",
  andijan: "andijon",
  fergana: "fargona",
  navoi: "navoiy",
  djizak: "jizzax",
  jizzakh: "jizzax",
  karshi: "qarshi",
  termez: "termiz",
  urgench: "urganch",
  gulistan: "guliston",
  kokand: "qoqon",
  margilan: "margilon",
  chirchik: "chirchiq",
  almalyk: "olmaliq",
  almazar: "olmazor",
  chilanzar: "chilonzor",
  yunusabad: "yunusobod",
  mirabad: "mirobod",
  yakkasaray: "yakkasaroy",
  oxongaron: "ohangaron",
  shaxrisabz: "shahrisabz",
};

const KIND_SUFFIX = /-(?:shahri|shahar|sh|tumani|tuman|rayon|r-n)$/;

/**
 * The slug of the one page a place has, however the vacancy or the link
 * writes it ("Тошкент", "Toshkent shahar", "toshkent" → toshkent-shahri), or
 * null when it is not a place we know.
 */
export function canonicalPlaceSlug(slug: string): string | null {
  // The district around the capital, not the capital.
  if (/^toshkent-tuman/.test(slug)) return null;
  for (const s of [slug, slug.replace(KIND_SUFFIX, "")]) {
    if (Object.hasOwn(SPELLINGS, s)) return SPELLINGS[s];
    if (KNOWN_PLACES.has(s)) return s;
    const dashed = WITHOUT_DASHES.get(s.replaceAll("-", ""));
    if (dashed) return canonicalPlaceSlug(dashed);
  }
  return null;
}

/** The stored name of a place by its canonical slug. */
export function placeNameBySlug(slug: string): string | null {
  return KNOWN_PLACES.get(slug) ?? null;
}

/** Every spelling in `cities` that belongs on the page of `slug`. */
export function citySpellings(slug: string, cities: string[]): string[] {
  return cities.filter((c) => canonicalPlaceSlug(slugify(c)) === slug);
}

const REGION_SLUGS = new Set(UZ_REGION_NAMES.map(slugify));

/**
 * The `/ish/[category]/[place]` pages that have an open vacancy, keyed
 * `${categoryName}\n${placeSlug}`, each with its count and freshest
 * `postedAt`: what the page itself will list, so the sitemap and the links
 * never point at an empty, missing or redirecting page.
 *
 * A place is the viloyat the vacancy sits in and the known town it names.
 */
export function landingPlaces(jobs: PlacedJob[]): Map<string, LandingPlace> {
  const out = new Map<string, LandingPlace>();
  const bump = (key: string, iso: string | null) => {
    const prev = out.get(key) ?? { count: 0, lastmod: null };
    const newer =
      iso && (!prev.lastmod || Date.parse(iso) > Date.parse(prev.lastmod));
    out.set(key, {
      count: prev.count + 1,
      lastmod: newer ? iso : prev.lastmod,
    });
  };
  for (const job of jobs) {
    if (!job.categoryName || job.salaryPeriod === "day") continue;
    const slugs = new Set<string>();
    const region = regionOfJob(job);
    if (region) slugs.add(slugify(region));
    const town = job.city ? canonicalPlaceSlug(slugify(job.city)) : null;
    // A viloyat's page counts by region, so a town only adds its own page.
    if (town && !REGION_SLUGS.has(town)) slugs.add(town);
    for (const slug of slugs)
      bump(`${job.categoryName}\n${slug}`, job.postedAt);
  }
  return out;
}

/** The indexable place pages of one trade, busiest first. */
export function placesOfCategory(
  places: Iterable<[string, LandingPlace]>,
  categoryName: string,
): { slug: string; name: string; count: number }[] {
  const out: { slug: string; name: string; count: number }[] = [];
  for (const [key, { count }] of places) {
    const [category, slug] = key.split("\n");
    const name = placeNameBySlug(slug);
    if (category === categoryName && name && count >= MIN_LANDING_JOBS)
      out.push({ slug, name, count });
  }
  return out.sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug));
}
