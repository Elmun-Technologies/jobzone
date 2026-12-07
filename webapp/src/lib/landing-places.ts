import { slugify } from "@/lib/slug";
import { regionMatchValues, UZ_REGION_NAMES } from "@/lib/uz-districts";

/** What the sitemap needs to know about one open vacancy. */
export interface PlacedJob {
  postedAt: string | null;
  categoryName: string | null;
  city: string | null;
  region: string | null;
  district: string | null;
}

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

/**
 * The `/ish/[category]/[place]` pages that have at least one open vacancy,
 * keyed `${categoryName}\n${placeSlug}`, each with its freshest `postedAt`.
 *
 * A place is the vacancy's typed city and the viloyat it sits in — the two
 * slugs that page resolves (a region slug first). Listing every category ×
 * every city instead filled the sitemap with empty pages, which search
 * engines read as thin content.
 */
export function landingPlaces(jobs: PlacedJob[]): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const bump = (key: string, iso: string | null) => {
    const prev = out.get(key);
    if (prev === undefined) out.set(key, iso);
    else if (iso && (!prev || Date.parse(iso) > Date.parse(prev)))
      out.set(key, iso);
  };
  for (const job of jobs) {
    if (!job.categoryName) continue;
    const slugs = new Set<string>();
    if (job.city) slugs.add(slugify(job.city));
    const region = regionOfJob(job);
    if (region) slugs.add(slugify(region));
    for (const slug of slugs) {
      if (slug) bump(`${job.categoryName}\n${slug}`, job.postedAt);
    }
  }
  return out;
}
