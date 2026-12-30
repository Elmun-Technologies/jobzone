import "server-only";

import { COLLECTIONS, type Collection } from "@/lib/collections";
import { getPublicJobCount } from "@/lib/data/jobs";
import { regionNames } from "@/lib/data/regions";
import { MIN_LANDING_JOBS } from "@/lib/landing-places";

/** The regions where this collection has enough vacancies to be indexed,
 * with their counts — the only ones worth a link or a sitemap entry. */
export async function collectionRegions(
  collection: Collection,
): Promise<{ region: string; count: number }[]> {
  const counts = await Promise.all(
    regionNames().map(async (region) => ({
      region,
      count: await getPublicJobCount({ ...collection.query, region }),
    })),
  );
  return counts.filter((r) => r.count >= MIN_LANDING_JOBS);
}

/** The collections with enough open vacancies in one region to be
 * indexed there, with their counts — what a region page links to. */
export async function regionCollections(
  region: string,
): Promise<{ collection: Collection; count: number }[]> {
  const counts = await Promise.all(
    COLLECTIONS.map(async (collection) => ({
      collection,
      count: await getPublicJobCount({ ...collection.query, region }),
    })),
  );
  return counts.filter((c) => c.count >= MIN_LANDING_JOBS);
}
