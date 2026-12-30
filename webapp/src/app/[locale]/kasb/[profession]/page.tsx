import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";

import {
  ProfessionLanding,
  professionMetadata,
} from "@/components/seo/profession-landing";
import { PROFESSIONS_SEO, professionBySlug } from "@/lib/professions-seo";

/**
 * /kasb/[profession] — "kassir ishi", "вакансии водителя" country-wide.
 * Cached public data only: rebuilt at most every five minutes and at once
 * on the "jobs" tag flush, so a new vacancy is listed as soon as it is
 * published (invariant #3).
 */
export const revalidate = 300;

export function generateStaticParams() {
  return PROFESSIONS_SEO.map((p) => ({ profession: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; profession: string }>;
}): Promise<Metadata> {
  const { locale, profession } = await params;
  const p = professionBySlug(profession);
  if (!p) return { title: "404" };
  return professionMetadata(p, locale, null);
}

export default async function ProfessionPage({
  params,
}: {
  params: Promise<{ locale: string; profession: string }>;
}) {
  const { locale, profession } = await params;
  setRequestLocale(locale);
  const p = professionBySlug(profession);
  if (!p) notFound();
  return <ProfessionLanding profession={p} locale={locale} region={null} />;
}
