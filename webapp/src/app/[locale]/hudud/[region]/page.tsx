import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { JobCard } from "@/components/jobs/job-card";
import { FaqSection } from "@/components/seo/faq-section";
import { JsonLd } from "@/components/seo/json-ld";
import { Container } from "@/components/ui/container";
import { landingPlaceLabel } from "@/lib/place-label";
import { categoryEmoji } from "@/lib/categories-meta";
import { categoryLabel } from "@/lib/category-label";
import {
  getRegionJobs,
  getRegionSnapshot,
  regionBySlug,
} from "@/lib/data/regions";
import { Link } from "@/i18n/navigation";
import { groupNumber } from "@/lib/format";
import { latestPostedAt } from "@/lib/geo-stats";
import {
  breadcrumbJsonLd,
  collectionPageJsonLd,
  jobsItemListJsonLd,
  landingRobots,
  localeAlternates,
  siteUrl,
  socialMetadata,
} from "@/lib/seo";
import {
  collectionCopy,
  collectionPath,
  collectionTitleIn,
} from "@/lib/collections";
import { regionCollections } from "@/lib/data/collections";
import { getProfessionTallies } from "@/lib/data/professions";
import { MIN_LANDING_JOBS } from "@/lib/landing-places";
import {
  PROFESSIONS_SEO,
  professionNames,
  professionPath,
} from "@/lib/professions-seo";
import { regionGuide } from "@/lib/region-guides";
import { slugify } from "@/lib/slug";
import { UZ_REGION_NAMES } from "@/lib/uz-districts";

/**
 * "All the work in this viloyat" — the long-tail page shape the local job
 * sites have and we did not: people search by place first ("Andijonda ish",
 * "работа в Фергане") and only then narrow by trade.
 *
 * Unlike the rest of the app this page is NOT force-dynamic. Nothing on it is
 * per-visitor except the saved-job hearts, and its data comes from the cached
 * public readers (see data/regions.ts), so it renders without a live Supabase
 * fan-out — which is what a crawler hitting fourteen of these back to back
 * needs, and what stops a cold serverless function from spending its budget on
 * round-trips before the first byte.
 */

const LANDING_LIMIT = 24;

/** Region name from a URL slug ("toshkent-shahri" → "Toshkent shahri"). */
function resolveRegion(slug: string): string | null {
  return regionBySlug(slug);
}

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

// The fourteen regions are a fixed list, so every one of these pages is built
// once and served from the edge instead of rendered per request.
export function generateStaticParams() {
  return UZ_REGION_NAMES.map((r) => ({ region: slugify(r) }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; region: string }>;
}): Promise<Metadata> {
  const { locale, region } = await params;
  const name = resolveRegion(region);
  if (!name) return { title: "404" };
  const place = landingPlaceLabel(locale, name);
  const t = await getTranslations({ locale, namespace: "regionPage" });
  const { total } = await getRegionSnapshot(name);
  const title = t("metaTitle", {
    region: place.name,
    regionIn: place.in,
    count: groupNumber(total),
    num: total,
  });
  // The region's own summary when it has one: fourteen pages sharing one
  // templated description read as near-duplicates to a search engine.
  const description =
    regionGuide(locale, name)?.summary ??
    t("metaDescription", { region: place.name, regionIn: place.in });
  return {
    title,
    description,
    robots: landingRobots(total),
    alternates: localeAlternates(locale, `hudud/${region}`),
    ...socialMetadata(locale, `hudud/${region}`, title, description),
  };
}

export default async function RegionLandingPage({
  params,
}: {
  params: Promise<{ locale: string; region: string }>;
}) {
  const { locale, region } = await params;
  setRequestLocale(locale);
  const name = resolveRegion(region);
  if (!name) notFound();
  const place = landingPlaceLabel(locale, name);
  const guide = regionGuide(locale, name);

  const t = await getTranslations("regionPage");
  const tl = await getTranslations("landingPage");
  const tfaq = await getTranslations("regionFaq");

  const [snapshot, jobs, collections, tallies] = await Promise.all([
    getRegionSnapshot(name),
    getRegionJobs(name, LANDING_LIMIT),
    regionCollections(name),
    getProfessionTallies(),
  ]);
  // Profession × region (/kasb/[profession]/[region]), busiest first, only
  // where the pair has enough vacancies to be indexed.
  const professions = PROFESSIONS_SEO.map((p) => ({
    p,
    count: tallies[p.slug]?.regions[name] ?? 0,
  }))
    .filter((x) => x.count >= MIN_LANDING_JOBS)
    .sort((a, b) => b.count - a.count);
  const tp = await getTranslations("professionPage");
  const tc = await getTranslations("collectionPage");

  const faqItems = Array.from({ length: 5 }, (_, i) => ({
    question: tfaq(`q${i + 1}`, { region: place.name, regionIn: place.in }),
    answer: tfaq(`a${i + 1}`, { region: place.name, regionIn: place.in }),
  }));

  const base = siteUrl();
  const localePath = `${base}/${locale}`;
  const canonicalUrl = `${localePath}/hudud/${region}`;

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: tl("breadcrumbHome"), url: localePath },
          { name: tl("breadcrumbJobs"), url: `${localePath}/jobs` },
          { name: place.name, url: canonicalUrl },
        ])}
      />
      <JsonLd
        data={collectionPageJsonLd({
          url: canonicalUrl,
          name: t("title", { region: place.name, regionIn: place.in }),
          description:
            guide?.summary ??
            t("intro", { region: place.name, regionIn: place.in }),
          categoryName: t("allCategories"),
          city: place.name,
          inLanguage: locale,
          itemCount: snapshot.total,
          dateModified: latestPostedAt(jobs) ?? undefined,
        })}
      />
      {jobs.length > 0 ? (
        <JsonLd data={jobsItemListJsonLd(jobs, locale)} />
      ) : null}

      <Container className="py-10 sm:py-14">
        <nav
          aria-label="breadcrumb"
          className="text-muted-foreground mb-4 flex flex-wrap items-center gap-1 text-sm"
        >
          <Link href="/" className="hover:text-foreground">
            {tl("breadcrumbHome")}
          </Link>
          <span aria-hidden>/</span>
          <Link href="/jobs" className="hover:text-foreground">
            {tl("breadcrumbJobs")}
          </Link>
          <span aria-hidden>/</span>
          <span className="text-foreground">{place.name}</span>
        </nav>

        <h1 className="text-foreground text-[clamp(2rem,4vw,3rem)] leading-[1.04] font-light tracking-[-0.045em] text-balance">
          {t("title", { region: place.name, regionIn: place.in })}
        </h1>
        <p className="text-muted-foreground mt-3 max-w-2xl text-pretty">
          {t("intro", { region: place.name, regionIn: place.in })}
        </p>
        {snapshot.total > 0 ? (
          <p className="text-muted-foreground mt-2 text-sm tabular-nums">
            {tl("resultsCount", {
              count: groupNumber(snapshot.total),
              num: snapshot.total,
            })}
          </p>
        ) : null}

        {/* Trade × region: the grid is the region page's whole job as an entry
            point — every card is a deeper long-tail URL that already exists
            (/ish/[category]/[city]) and had nothing linking to it. */}
        {snapshot.categories.length > 0 ? (
          <section className="mt-8">
            <h2 className="text-foreground mb-4 text-xl font-bold">
              {tl("byCategory")}
            </h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {snapshot.categories.map((c) => (
                <li key={c.slug}>
                  <Link
                    href={`/ish/${c.slug}/${slugify(name)}`}
                    className="border-border bg-card hover:border-foreground/25 flex h-full flex-col gap-2 rounded-xl border p-4 transition-all hover:shadow-sm"
                  >
                    <span className="text-2xl leading-none">
                      {categoryEmoji({ slug: c.slug, name: c.name })}
                    </span>
                    <span className="text-foreground leading-snug font-semibold">
                      {categoryLabel(locale, c)}
                    </span>
                    <span className="text-muted-foreground mt-auto text-sm">
                      {t("vacancyCount", {
                        count: groupNumber(c.count),
                        num: c.count,
                      })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {professions.length > 0 ? (
          <section className="mt-10">
            <h2 className="text-foreground mb-4 text-xl font-bold">
              {tp("sectionTitle")}
            </h2>
            <ul className="flex flex-wrap gap-2">
              {professions.map(({ p, count }) => (
                <li key={p.slug}>
                  <Link
                    href={`/${professionPath(p.slug, slugify(name))}`}
                    className="border-border bg-card hover:border-foreground/25 inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors"
                  >
                    {tp("h1In", {
                      ...professionNames(p, locale),
                      city: place.name,
                      cityIn: place.in,
                    })}
                    <span className="text-muted-foreground ml-1.5">
                      {groupNumber(count)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Collection × region (/toplam/[collection]/[region]): "tajribasiz
            ish", "vahta" and the rest in this viloyat, only where there are
            enough vacancies for the page to be indexed. */}
        {collections.length > 0 ? (
          <section className="mt-10">
            <h2 className="text-foreground mb-4 text-xl font-bold">
              {tc("sectionTitle")}
            </h2>
            <ul className="flex flex-wrap gap-2">
              {collections.map(({ collection, count }) => (
                <li key={collection.slug}>
                  <Link
                    href={`/${collectionPath(collection.slug, name)}`}
                    className="border-border bg-card hover:border-foreground/25 inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors"
                  >
                    {collectionTitleIn(
                      collectionCopy(collection, locale),
                      place,
                    )}
                    <span className="text-muted-foreground ml-1.5">
                      {groupNumber(count)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="mt-10">
          <h2 className="text-foreground mb-4 text-xl font-bold">
            {t("latest", { region: place.name, regionIn: place.in })}
          </h2>
          {jobs.length > 0 ? (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {jobs.map((job) => (
                <li key={job.id}>
                  <JobCard job={job} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{tl("empty")}</p>
          )}
        </section>

        {/* The region's own profile (lib/region-guides): its economy and
            main towns, so each of the fourteen pages has text of its own. */}
        {guide ? (
          <section className="mt-10 max-w-3xl">
            <h2 className="text-foreground text-xl font-bold">
              {t("guideTitle", { region: place.name, regionIn: place.in })}
            </h2>
            <p className="text-muted-foreground mt-3 text-pretty">
              {guide.summary}
            </p>
            <h3 className="text-foreground mt-6 text-base font-semibold">
              {t("guideIndustries")}
            </h3>
            <ul className="mt-3 flex flex-wrap gap-2">
              {guide.industries.map((item) => (
                <li
                  key={item}
                  className="border-border bg-card rounded-full border px-3 py-1.5 text-sm"
                >
                  {item}
                </li>
              ))}
            </ul>
            <h3 className="text-foreground mt-6 text-base font-semibold">
              {t("guidePlaces")}
            </h3>
            <p className="text-muted-foreground mt-2 text-pretty">
              {guide.places.join(" · ")}
            </p>
          </section>
        ) : null}

        {/* Sideways links: the other thirteen regions, so a visitor (and a
            crawler) can move across the whole set from any one of them. */}
        <section className="mt-10">
          <h2 className="text-foreground mb-3 text-xl font-bold">
            {t("otherRegions")}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {UZ_REGION_NAMES.filter((r) => r !== name).map((r) => (
              <li key={r}>
                <Link
                  href={`/hudud/${slugify(r)}`}
                  className="border-border bg-card hover:border-foreground/25 inline-block rounded-full border px-3 py-1.5 text-sm transition-colors"
                >
                  {landingPlaceLabel(locale, r).name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </Container>

      <FaqSection
        heading={tfaq("heading", { region: place.name, regionIn: place.in })}
        items={faqItems}
      />
    </>
  );
}
