import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { JobCard } from "@/components/jobs/job-card";
import { FaqSection } from "@/components/seo/faq-section";
import { JsonLd } from "@/components/seo/json-ld";
import { QuickFacts } from "@/components/seo/quick-facts";
import { Container } from "@/components/ui/container";
import { Link } from "@/i18n/navigation";
import {
  COLLECTIONS,
  type Collection,
  collectionCopy,
  collectionPath,
  collectionTitleIn,
} from "@/lib/collections";
import { collectionRegions } from "@/lib/data/collections";
import { getPublicJobCount, getPublicJobs } from "@/lib/data/jobs";
import { groupNumber, salaryRangeUzsText } from "@/lib/format";
import { latestPostedAt, uzsSalaryRange } from "@/lib/geo-stats";
import { MIN_LANDING_JOBS } from "@/lib/landing-places";
import { landingPlaceLabel } from "@/lib/place-label";
import {
  breadcrumbJsonLd,
  collectionPageJsonLd,
  jobsItemListJsonLd,
  landingRobots,
  localeAlternates,
  metaDescription,
  siteUrl,
  socialMetadata,
} from "@/lib/seo";

/** Enough cards for the ItemList without a slow first byte; the rest of
 * the list is one link away on /jobs with the same filter. */
const LANDING_LIMIT = 30;

const chip =
  "border-border bg-card hover:border-foreground/25 inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors";

function heading(
  collection: Collection,
  locale: string,
  region: string | null,
): string {
  const copy = collectionCopy(collection, locale);
  return region
    ? collectionTitleIn(copy, landingPlaceLabel(locale, region))
    : copy.title;
}

export async function collectionMetadata(
  collection: Collection,
  locale: string,
  region: string | null,
): Promise<Metadata> {
  const copy = collectionCopy(collection, locale);
  const t = await getTranslations({ locale, namespace: "collectionPage" });
  const count = await getPublicJobCount({
    ...collection.query,
    region: region ?? undefined,
  });
  const name = heading(collection, locale, region);
  const title = t("metaTitle", {
    title: name,
    count: groupNumber(count),
    num: count,
  });
  // One line of at most 155 characters, like every other landing.
  const description =
    metaDescription(
      region
        ? t("metaDescriptionIn", { title: name, summary: copy.summary })
        : copy.summary,
    ) ?? copy.summary;
  const path = collectionPath(collection.slug, region);
  return {
    title,
    description,
    // A region page needs as many vacancies as a trade × city page does
    // before it asks to be indexed; the country page, one.
    robots: landingRobots(count, region ? MIN_LANDING_JOBS : 1),
    alternates: localeAlternates(locale, path),
    ...socialMetadata(locale, path, title, description),
  };
}

/**
 * One collection landing, country-wide (`region` null) or in one viloyat.
 *
 * Shape follows the trade landings: breadcrumb, H1, intro, quick facts,
 * the newest 30 cards, links to the same collection by region, links to
 * the other collections, and an FAQ whose visible text matches its
 * FAQPage JSON-LD.
 */
export async function CollectionLanding({
  collection,
  locale,
  region,
}: {
  collection: Collection;
  locale: string;
  region: string | null;
}) {
  const copy = collectionCopy(collection, locale);
  const t = await getTranslations("collectionPage");
  const tl = await getTranslations("landingPage");
  const query = { ...collection.query, region: region ?? undefined };

  const [jobs, count, regions] = await Promise.all([
    getPublicJobs({ ...query, limit: LANDING_LIMIT }),
    getPublicJobCount(query),
    collectionRegions(collection),
  ]);

  const base = siteUrl();
  const home = `${base}/${locale}`;
  const countryUrl = `${home}/${collectionPath(collection.slug)}`;
  const canonicalUrl = `${home}/${collectionPath(collection.slug, region)}`;
  const name = heading(collection, locale, region);
  const place = region ? landingPlaceLabel(locale, region) : null;
  const range = uzsSalaryRange(jobs);
  const updated = latestPostedAt(jobs);
  const jobsHref = `/jobs?${collection.jobsParams}${
    region ? `&region=${encodeURIComponent(region)}` : ""
  }`;

  const crumbs = [
    { name: tl("breadcrumbHome"), url: home },
    { name: tl("breadcrumbJobs"), url: `${home}/jobs` },
    { name: copy.name, url: countryUrl },
    ...(place ? [{ name: place.name, url: canonicalUrl }] : []),
  ];

  return (
    <>
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <JsonLd
        data={collectionPageJsonLd({
          url: canonicalUrl,
          name,
          description: copy.summary,
          categoryName: copy.name,
          city: place?.name,
          inLanguage: locale,
          itemCount: count,
          dateModified: updated ?? undefined,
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
          {place ? (
            <>
              <Link
                href={`/${collectionPath(collection.slug)}`}
                className="hover:text-foreground"
              >
                {copy.name}
              </Link>
              <span aria-hidden>/</span>
              <span className="text-foreground font-medium">{place.name}</span>
            </>
          ) : (
            <span className="text-foreground font-medium">{copy.name}</span>
          )}
        </nav>

        <h1 className="text-foreground text-[clamp(2rem,4vw,3rem)] leading-[1.04] font-light tracking-[-0.045em] text-balance">
          {name}
        </h1>
        <p className="text-muted-foreground mt-3 max-w-2xl text-lg text-pretty">
          {copy.intro}
        </p>

        <QuickFacts
          label={tl("quickFactsLabel")}
          items={[
            { label: tl("factVacancies"), value: groupNumber(count) },
            {
              label: tl("factSalaryRange"),
              value: range
                ? salaryRangeUzsText(range.low, range.high, locale)
                : tl("factSalaryNa"),
            },
            place
              ? { label: t("factRegion"), value: place.name }
              : {
                  label: t("factRegions"),
                  value:
                    regions.length > 0
                      ? String(regions.length)
                      : tl("factCitiesNa"),
                },
          ]}
          updatedIso={updated}
          updatedLabel={tl("factUpdated")}
        />

        {jobs.length > 0 ? (
          <>
            <ul className="mt-8 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {jobs.map((job) => (
                <li key={job.id}>
                  <JobCard job={job} />
                </li>
              ))}
            </ul>
            {count > jobs.length ? (
              <p className="mt-6">
                <Link
                  href={jobsHref}
                  className="text-foreground font-semibold underline underline-offset-4"
                >
                  {t("seeAll", { count: groupNumber(count) })}
                </Link>
              </p>
            ) : null}
          </>
        ) : (
          <p className="border-border bg-muted/30 mt-8 rounded-xl border p-6 text-center text-sm">
            {tl("empty")}
          </p>
        )}

        {regions.some((r) => r.region !== region) ? (
          <section className="mt-14">
            <h2 className="text-foreground text-xl font-bold">
              {t("byRegion")}
            </h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {regions
                .filter((r) => r.region !== region)
                .map((r) => (
                  <li key={r.region}>
                    <Link
                      href={`/${collectionPath(collection.slug, r.region)}`}
                      className={chip}
                    >
                      {collectionTitleIn(
                        copy,
                        landingPlaceLabel(locale, r.region),
                      )}
                      <span className="text-muted-foreground ml-1.5">
                        {groupNumber(r.count)}
                      </span>
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        ) : null}

        <section className="mt-14">
          <h2 className="text-foreground text-xl font-bold">
            {t("otherCollections")}
          </h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {COLLECTIONS.filter((c) => c.slug !== collection.slug).map((c) => (
              <li key={c.slug}>
                <Link href={`/${collectionPath(c.slug)}`} className={chip}>
                  {collectionCopy(c, locale).name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </Container>

      <FaqSection heading={t("faqHeading")} items={copy.faq} />
    </>
  );
}
