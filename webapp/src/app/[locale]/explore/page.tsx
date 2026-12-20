import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { JobsMap } from "@/components/map/jobs-map";
import { getCompanyRatings } from "@/lib/data/companies";
import { getMapJobs } from "@/lib/data/jobs";
import { localeAlternates, socialMetadata } from "@/lib/seo";

// The map reads the live open-job feed through the session client (it hides
// the vacancies this seeker archived), so a static prerender would both freeze
// the pins at build time — new postings must show immediately (invariant #3) —
// and bake one visitor's archive into everyone's map. Render per request.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "explore" });
  return {
    title: t("title"),
    description: t("subtitle"),
    alternates: localeAlternates(locale, "explore"),
    ...socialMetadata(locale, "explore", t("title"), t("subtitle")),
  };
}

export default async function ExplorePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("explore");
  // Every open vacancy up to the map's cap (light columns only), plus the
  // true open total for the list heading.
  const [{ jobs, total }, ratings] = await Promise.all([
    getMapJobs(),
    getCompanyRatings(),
  ]);

  return (
    <div className="relative">
      {/* The map fills the viewport, so the H1 is visually hidden but stays
          in the DOM — SEO + a11y (screen readers announce the page purpose)
          without a header bar competing with the map for space. */}
      <h1 className="sr-only">{t("title")}</h1>
      <JobsMap jobs={jobs} total={total} ratings={ratings} fullBleed />
    </div>
  );
}
