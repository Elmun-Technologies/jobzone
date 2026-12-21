import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { JobsMap } from "@/components/map/jobs-map";
import { getCompanyRatings } from "@/lib/data/companies";
import { getMapJobs } from "@/lib/data/jobs";
import { localeAlternates, socialMetadata } from "@/lib/seo";

// Every map and total uses the current visitor's archive and pay scope.
export const dynamic = "force-dynamic";

type ExploreProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ pay?: string | string[] }>;
};

async function mapScope({ params, searchParams }: ExploreProps) {
  const [{ locale }, { pay }] = await Promise.all([params, searchParams]);
  return { locale, daily: pay === "daily" };
}

export async function generateMetadata(props: ExploreProps): Promise<Metadata> {
  const { locale, daily } = await mapScope(props);
  const t = await getTranslations({ locale, namespace: "explore" });
  const title = daily ? `${t("map.daily")} · ${t("title")}` : t("title");
  const description = daily ? t("map.dailyNote") : t("subtitle");
  const path = daily ? "explore?pay=daily" : "explore";
  return {
    title,
    description,
    alternates: localeAlternates(locale, path),
    ...socialMetadata(locale, path, title, description),
  };
}

export default async function ExplorePage(props: ExploreProps) {
  const { locale, daily } = await mapScope(props);
  setRequestLocale(locale);
  const [t, { jobs, total, nextOffset }, ratings] = await Promise.all([
    getTranslations("explore"),
    getMapJobs(undefined, daily),
    getCompanyRatings(),
  ]);

  return (
    <div className="relative">
      <h1 className="sr-only">{daily ? t("map.daily") : t("title")}</h1>
      {/* A late page from the previous scope must never enter the new map. */}
      <JobsMap
        key={daily ? "daily" : "regular"}
        daily={daily}
        jobs={jobs}
        total={total}
        nextOffset={nextOffset}
        ratings={ratings}
        fullBleed
      />
    </div>
  );
}
