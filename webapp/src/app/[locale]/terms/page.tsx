import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";

import { LegalArticle } from "@/components/account/legal-document";
import { getTermsOfService } from "@/lib/legal";
import { localeAlternates, socialMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const doc = getTermsOfService(locale);
  return {
    title: doc.title,
    description: doc.intro,
    alternates: localeAlternates(locale, "terms"),
    ...socialMetadata(locale, "terms", doc.title, doc.intro),
    robots: { index: true, follow: true },
  };
}

export default async function TermsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const doc = getTermsOfService(locale);
  return <LegalArticle doc={doc} />;
}
