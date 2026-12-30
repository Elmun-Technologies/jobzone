import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";

import {
  CollectionLanding,
  collectionMetadata,
} from "@/components/seo/collection-landing";
import { collectionBySlug } from "@/lib/collections";
import { regionBySlug } from "@/lib/data/regions";

/**
 * /toplam/[collection]/[region] — a collection in one viloyat ("Samarqandda
 * tajribasiz ish"). 8 collections × 14 regions: rendered on first request
 * and cached rather than prebuilt, and noindex until the pair has as many
 * open vacancies as a trade × city landing needs.
 */
export const revalidate = 300;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; collection: string; region: string }>;
}): Promise<Metadata> {
  const { locale, collection, region } = await params;
  const c = collectionBySlug(collection);
  const r = regionBySlug(region);
  if (!c || !r) return { title: "404" };
  return collectionMetadata(c, locale, r);
}

export default async function CollectionRegionPage({
  params,
}: {
  params: Promise<{ locale: string; collection: string; region: string }>;
}) {
  const { locale, collection, region } = await params;
  setRequestLocale(locale);
  const c = collectionBySlug(collection);
  const r = regionBySlug(region);
  if (!c || !r) notFound();
  return <CollectionLanding collection={c} locale={locale} region={r} />;
}
