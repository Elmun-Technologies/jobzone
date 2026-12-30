import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";

import {
  CollectionLanding,
  collectionMetadata,
} from "@/components/seo/collection-landing";
import { COLLECTIONS, collectionBySlug } from "@/lib/collections";

/**
 * /toplam/[collection] — one cross-trade list ("tajribasiz ish", "vahta
 * ishi"…) country-wide. Cached public data only, like the trade landings:
 * rebuilt at most every five minutes and at once on the "jobs" tag flush,
 * so a new vacancy is listed as soon as it is published (invariant #3).
 */
export const revalidate = 300;

export function generateStaticParams() {
  return COLLECTIONS.map((c) => ({ collection: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; collection: string }>;
}): Promise<Metadata> {
  const { locale, collection } = await params;
  const c = collectionBySlug(collection);
  if (!c) return { title: "404" };
  return collectionMetadata(c, locale, null);
}

export default async function CollectionPage({
  params,
}: {
  params: Promise<{ locale: string; collection: string }>;
}) {
  const { locale, collection } = await params;
  setRequestLocale(locale);
  const c = collectionBySlug(collection);
  if (!c) notFound();
  return <CollectionLanding collection={c} locale={locale} region={null} />;
}
