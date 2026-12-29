import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { AppsSection } from "@/components/home/apps-section";
import { CategoryCards } from "@/components/home/category-cards";
import { EmployerPanel } from "@/components/home/employer-panel";
import { DiscoveryProvider } from "@/components/home/discovery";
import { ForYouGrid } from "@/components/home/for-you-grid";
import { HomeHero } from "@/components/home/home-hero";
import { WhereSection } from "@/components/home/where-section";
import { Panel, SectionHeading } from "@/components/home/section-heading";
import { WhySection } from "@/components/home/why-section";
import { LandingMap } from "@/components/landing/landing-map";
import { pickLandingMapJobs } from "@/components/landing/landing-map-shared";
import { FaqSection } from "@/components/seo/faq-section";
import { JsonLd } from "@/components/seo/json-ld";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { appLinks, hasAnyAppLink } from "@/lib/app-links";
import { getCategoriesWithCounts } from "@/lib/data/categories";
import { getCompanyRatings } from "@/lib/data/companies";
import { getPublicJobCount, getPublicJobs } from "@/lib/data/jobs";
import { getMarketplaceStats } from "@/lib/data/regions";
import { groupNumber } from "@/lib/format";
import { pickFreshStat } from "@/lib/home-stats";
import {
  localeAlternates,
  orgJsonLd,
  socialMetadata,
  websiteJsonLd,
} from "@/lib/seo";
import { cn } from "@/lib/utils";

// Nothing here is read per visitor any more, so the home page is prerendered
// and served from the CDN — the single biggest thing standing between a
// first-time visitor and a painted page.
//
// The feed reads go through the cached public readers, which a publish, close
// or edit flushes via the "jobs" tag, so a new vacancy still shows up at once
// (invariant #3). The saved hearts fill in from the browser
// (SavedJobsProvider). DiscoveryProvider removes archived and applied-to
// jobs from the recommendation cards in the browser after sign-in.

/**
 * Rebuilt at most every five minutes, and immediately whenever an employer
 * publishes, closes, edits or boosts a vacancy (`revalidateTag("jobs")`).
 *
 * The tag flush is what makes invariant #3 hold — a new posting is visible at
 * once. This window is the safety net under it: publishing also happens where
 * no server action runs, from the `publish_due_jobs()` cron and the payment
 * webhook, and vacancies expire on a timestamp nobody flushes. Without a
 * window those changes would sit behind stale HTML indefinitely.
 */
export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const title = t("homeTitle");
  const description = t("homeDescription");
  return {
    title: { absolute: title },
    description,
    alternates: localeAlternates(locale, ""),
    ...socialMetadata(locale, "", title, description),
  };
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const tj = await getTranslations("jobs");
  const tm = await getTranslations("explore.map");
  const tfaq = await getTranslations("homeFaq");

  // Compact FAQ set (7 Q/A) — visible HTML + FAQPage JSON-LD via
  // FaqSection. Kept in the messages catalog so uz/ru/en can drift as
  // needed; the message-parity test blocks a locale skipping a key.
  const faqItems = Array.from({ length: 7 }, (_, i) => ({
    question: tfaq(`q${i + 1}`),
    answer: tfaq(`a${i + 1}`),
  }));

  const [feed, ratings, categories, today, market] = await Promise.all([
    // One read feeds the hero's newest three, the "Siz uchun" pool (ranked
    // per visitor in the browser) and the map's pins (the landing map wants a salaried set of up to eight).
    getPublicJobs({ limit: 24 }),
    // Live company ratings for the pins' hover cards.
    getCompanyRatings(),
    getCategoriesWithCounts(),
    // Open vacancies posted in the last 24 hours (posted_at ≥ now − 1 day).
    getPublicJobCount({ postedWithin: 1 }),
    // Companies hiring / regions covered — the hero's honest second figure
    // when "added today" is nearly the whole feed (lib/home-stats).
    getMarketplaceStats(),
  ]);
  // The marketplace aggregate already includes the nationwide count.
  const total =
    market.openJobs || (feed.length ? await getPublicJobCount() : 0);
  const fresh = pickFreshStat({
    total,
    today,
    hiringCompanies: market.hiringCompanies,
    activeRegions: market.activeRegions,
  });
  const recent = feed.slice(0, 6);
  const pinned = pickLandingMapJobs(feed);
  // Ship only ratings the visible pins can use.
  const pinRatings = Object.fromEntries(
    pinned
      .filter((job) => ratings[job.companyId])
      .map((job) => [job.companyId, ratings[job.companyId]]),
  );

  // Section numbers follow what is actually rendered, so a hidden block
  // (no categories yet, no app links configured) never leaves a gap.
  let n = 0;
  const next = () => `${String(++n).padStart(2, "0")}.`;
  const hasCategories = categories.some((c) => c.count > 0);
  const categoriesIndex = hasCategories ? next() : "";
  const recentIndex = recent.length > 0 ? next() : "";
  // No pins (launch week, nothing with an address yet): an empty map reading
  // "0 vacancies" is the worst first impression — leave the section out, the
  // way the category and recent sections drop out when they have nothing.
  const mapIndex = pinned.length > 0 ? next() : "";
  const whereIndex = next();
  const appsIndex = hasAnyAppLink(appLinks()) ? next() : "";
  const whyIndex = next();
  const employerIndex = next();

  return (
    <>
      {/* Organization + WebSite (with SearchAction) — enables the Sitelinks
          search box and cements the brand knowledge panel. Rendered once on
          the home page; the layout adds nothing global to keep this scoped. */}
      <JsonLd data={orgJsonLd()} />
      <JsonLd data={websiteJsonLd(locale)} />

      <DiscoveryProvider jobs={feed}>
        <HomeHero
          categories={categories}
          total={total}
          fresh={fresh}
          latest={feed}
        />

        {hasCategories ? (
          <CategoryCards index={categoriesIndex} categories={categories} />
        ) : null}

        {/* Fresh vacancies straight on the canvas — white cards on grey, no
          panel around them, so the page breathes between the big panels. */}
        {recent.length > 0 ? (
          <section className="px-2 py-10 sm:px-4 sm:py-14">
            <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
              <SectionHeading
                index={recentIndex}
                eyebrow={t("forYouTitle")}
                title={
                  total > 0
                    ? t("jobCount", { count: groupNumber(total), num: total })
                    : t("forYouTitle")
                }
                lead={t("forYouLead")}
                action={
                  <Link
                    href="/jobs"
                    className={cn(
                      buttonVariants({ variant: "ink", size: "md" }),
                      "gap-2",
                    )}
                  >
                    {t("viewAll")}
                  </Link>
                }
              />
            </div>
            <ForYouGrid />
          </section>
        ) : null}
      </DiscoveryProvider>

      {/* The map — every vacancy with an address, around you. */}
      {mapIndex ? (
        <Panel id="map">
          <SectionHeading
            index={mapIndex}
            eyebrow={t("mapTitle")}
            title={t("mapLead")}
            action={
              <Link
                href="/explore"
                className={cn(
                  buttonVariants({ variant: "outline", size: "md" }),
                )}
              >
                {t("exploreCta")}
              </Link>
            }
          />
          <div className="mt-8">
            <LandingMap
              jobs={pinned}
              ratings={pinRatings}
              labels={{
                chipNearMe: tm("nearMe"),
                chipSalary: tm("salaryFrom"),
                chipSchedule: tm("schedule22"),
                results: tm("results", { count: pinned.length }),
                nearMeCta: tm("nearMe"),
                youAreHere: tm("youAreHere"),
                pinHint: t("mapLead"),
                negotiable: tj("negotiable"),
                zoomIn: t("map.zoomIn"),
                zoomOut: t("map.zoomOut"),
              }}
            />
          </div>
        </Panel>
      ) : null}

      <WhereSection index={whereIndex} />

      {appsIndex ? <AppsSection index={appsIndex} /> : null}

      <WhySection index={whyIndex} />

      {/* FAQ — visible + FAQPage JSON-LD. GEO signal: LLMs quote FAQ answers
          verbatim, and Google may render this as a rich result. */}
      <FaqSection heading={tfaq("heading")} items={faqItems} />

      <EmployerPanel index={employerIndex} />
    </>
  );
}
