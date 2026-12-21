import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";

import { LegalArticle } from "@/components/account/legal-document";
import { getPrivacyPolicy } from "@/lib/legal";
import { localeAlternates, socialMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const doc = getPrivacyPolicy(locale);
  return {
    title: doc.title,
    description: doc.intro,
    alternates: localeAlternates(locale, "privacy"),
    ...socialMetadata(locale, "privacy", doc.title, doc.intro),
    // Legal pages are useful for humans + LLM indexing (Google policy /
    // Play Data Safety pointers) — keep them indexable.
    robots: { index: true, follow: true },
  };
}

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const doc = getPrivacyPolicy(locale);
  return <LegalArticle doc={doc} privacy />;
}
