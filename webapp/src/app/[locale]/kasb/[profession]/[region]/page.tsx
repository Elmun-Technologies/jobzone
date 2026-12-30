import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";

import {
  ProfessionLanding,
  professionMetadata,
} from "@/components/seo/profession-landing";
import { regionBySlug } from "@/lib/data/regions";
import { professionBySlug } from "@/lib/professions-seo";

/**
 * /kasb/[profession]/[region] — "Samarqandda haydovchi ishi". 31
 * professions × 14 regions: rendered on first request and cached rather
 * than prebuilt, and noindex until the pair has as many open vacancies as
 * a trade × city landing needs.
 */
export const revalidate = 300;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; profession: string; region: string }>;
}): Promise<Metadata> {
  const { locale, profession, region } = await params;
  const p = professionBySlug(profession);
  const r = regionBySlug(region);
  if (!p || !r) return { title: "404" };
  return professionMetadata(p, locale, r);
}

export default async function ProfessionRegionPage({
  params,
}: {
  params: Promise<{ locale: string; profession: string; region: string }>;
}) {
  const { locale, profession, region } = await params;
  setRequestLocale(locale);
  const p = professionBySlug(profession);
  const r = regionBySlug(region);
  if (!p || !r) notFound();
  return <ProfessionLanding profession={p} locale={locale} region={r} />;
}
