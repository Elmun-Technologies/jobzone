import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { JobCard } from "@/components/jobs/job-card";
import { FaqSection } from "@/components/seo/faq-section";
import { JsonLd } from "@/components/seo/json-ld";
import { QuickFacts } from "@/components/seo/quick-facts";
import { Container } from "@/components/ui/container";
import {
  getCategoryByHistoricalSlug,
  getCategoryBySlug,
} from "@/lib/data/categories";
import { placeLabel } from "@/lib/place-label";
import { getCities, getPublicJobCount, getPublicJobs } from "@/lib/data/jobs";
import {
  getRegionCategoryCount,
  getRegionCategoryJobs,
  regionBySlug,
} from "@/lib/data/regions";
import { Link } from "@/i18n/navigation";
import { categoryLabel } from "@/lib/category-label";
import { groupNumber, salaryRangeUzsText } from "@/lib/format";
import { latestPostedAt, uzsSalaryRange } from "@/lib/geo-stats";
import {
  breadcrumbJsonLd,
  collectionPageJsonLd,
  jobsItemListJsonLd,
  landingRobots,
  localeAlternates,
  siteUrl,
  socialMetadata,
} from "@/lib/seo";
import { slugify } from "@/lib/slug";

// Cached public data only, no per-visitor read — so this can be prerendered
// and served from the CDN. A new posting surfaces immediately via the "jobs"
// tag flush (and within the readers' window otherwise), which is what
// invariant #3 requires. Like the category landing above it, this shows the
// whole market: a vacancy a seeker archived is still listed here.
const LANDING_LIMIT = 30;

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

/**
 * Rendered on first request, then cached — deliberately not prebuilt.
 *
 * This is a trade × city matrix: a couple of dozen categories against every
 * city with a posting, most of which nobody will ever ask for. Building all of
 * them would cost minutes and megabytes to serve a long tail on the off
 * chance; building the ones that are actually visited costs one slow request
 * each. Next needs the export to treat the route as prerenderable at all.
 */
export function generateStaticParams() {
  return [];
}

/** The place a URL segment names. A viloyat first: every trade card on a
 * region page links here with the region's slug, and its count covers the
 * whole region (region, district or typed city), so this page must list the
 * same set. Otherwise a city string used in the jobs table. Null when the
 * slug matches nothing, so the caller can 404 rather than show an empty
 * page. */
async function resolvePlace(
  slug: string,
): Promise<{ name: string; region: boolean } | null> {
  const region = regionBySlug(slug);
  if (region) return { name: region, region: true };
  const cities = await getCities();
  const city = cities.find((c) => slugify(c) === slug);
  return city ? { name: city, region: false } : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; category: string; city: string }>;
}): Promise<Metadata> {
  const { locale, category, city } = await params;
  const cat = await getCategoryBySlug(category);
  const place = await resolvePlace(city);
  if (!cat || !place) return { title: "404" };
  const label = categoryLabel(locale, cat);
  const cityName = place.name;
  const where = placeLabel(locale, cityName);
  const t = await getTranslations({ locale, namespace: "landingPage" });
  const title = t("metaTitleCategoryCity", {
    city: where.name,
    cityIn: where.in,
    category: label,
  });
  const description = t("metaDescriptionCategoryCity", {
    city: where.name,
    cityIn: where.in,
    category: label,
  });
  return {
    title,
    description,
    robots: landingRobots(
      place.region
        ? await getRegionCategoryCount(cityName, cat.name)
        : await getPublicJobCount({ category: cat.name, city: cityName }),
    ),
    alternates: localeAlternates(locale, `ish/${category}/${city}`),
    ...socialMetadata(locale, `ish/${category}/${city}`, title, description),
  };
}

export default async function CategoryCityLandingPage({
  params,
}: {
  params: Promise<{ locale: string; category: string; city: string }>;
}) {
  const { locale, category, city } = await params;
  setRequestLocale(locale);
  const [cat, place] = await Promise.all([
    getCategoryBySlug(category),
    resolvePlace(city),
  ]);
  if (!place) notFound();
  const cityName = place.name;
  const where = placeLabel(locale, cityName);
  if (!cat) {
    const historical = await getCategoryByHistoricalSlug(category);
    if (historical) {
      permanentRedirect(`/${locale}/ish/${historical.slug}/${city}`);
    }
    notFound();
  }
  const label = categoryLabel(locale, cat);

  const t = await getTranslations("landingPage");
  const tfaq = await getTranslations("landingFaq");
  // City-scoped FAQ reuses the category FAQ but binds {category} to
  // the current category name. The city context is embedded in the
  // surrounding page copy (H1 / intro), which is what an LLM will
  // read alongside the FAQ answer.
  const faqItems = Array.from({ length: 7 }, (_, i) => ({
    question: tfaq(`q${i + 1}`, { category: label }),
    answer: tfaq(`a${i + 1}`, { category: label }),
  }));
  const faqHeading = tfaq("heading", { category: label });

  const [jobs, count, cities] = await Promise.all([
    place.region
      ? getRegionCategoryJobs(cityName, cat.name, LANDING_LIMIT)
      : getPublicJobs({
          category: cat.name,
          city: cityName,
          limit: LANDING_LIMIT,
        }),
    place.region
      ? getRegionCategoryCount(cityName, cat.name)
      : getPublicJobCount({ category: cat.name, city: cityName }),
    getCities(),
  ]);

  const base = siteUrl();
  const localePath = `${base}/${locale}`;
  const canonicalUrl = `${localePath}/ish/${category}/${city}`;

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: t("breadcrumbHome"), url: `${localePath}` },
          { name: t("breadcrumbJobs"), url: `${localePath}/jobs` },
          { name: label, url: `${localePath}/ish/${category}` },
          { name: where.name, url: canonicalUrl },
        ])}
      />
      <JsonLd
        data={collectionPageJsonLd({
          url: canonicalUrl,
          name: t("titleCategoryCity", {
            city: where.name,
            cityIn: where.in,
            category: label,
          }),
          description: t("introCategoryCity", {
            city: where.name,
            cityIn: where.in,
            category: label,
          }),
          categoryName: label,
          city: where.name,
          inLanguage: locale,
          itemCount: count,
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
            {t("breadcrumbHome")}
          </Link>
          <span aria-hidden>/</span>
          <Link href="/jobs" className="hover:text-foreground">
            {t("breadcrumbJobs")}
          </Link>
          <span aria-hidden>/</span>
          <Link href={`/ish/${category}`} className="hover:text-foreground">
            {label}
          </Link>
          <span aria-hidden>/</span>
          <span className="text-foreground font-medium">{where.name}</span>
        </nav>

        <h1 className="text-foreground text-[clamp(2rem,4vw,3rem)] leading-[1.04] font-light tracking-[-0.045em] text-balance">
          {t("titleCategoryCity", {
            city: where.name,
            cityIn: where.in,
            category: label,
          })}
        </h1>
        <p className="text-muted-foreground mt-3 max-w-2xl text-lg text-pretty">
          {t("introCategoryCity", {
            city: where.name,
            cityIn: where.in,
            category: label,
          })}
        </p>

        {/* GEO quick-facts strip — same shape as the category landing,
            but the "Cities" slot is dropped (the page IS one city). */}
        {(() => {
          const range = uzsSalaryRange(jobs);
          const updated = latestPostedAt(jobs);
          return (
            <QuickFacts
              label={t("quickFactsLabel")}
              items={[
                {
                  label: t("factVacancies"),
                  value: groupNumber(count),
                },
                {
                  label: t("factSalaryRange"),
                  value: range
                    ? salaryRangeUzsText(range.low, range.high, locale)
                    : t("factSalaryNa"),
                },
                { label: t("factCities"), value: where.name },
              ]}
              updatedIso={updated}
              updatedLabel={t("factUpdated")}
            />
          );
        })()}

        {jobs.length > 0 ? (
          <ul className="mt-8 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {jobs.map((job) => (
              <li key={job.id}>
                <JobCard job={job} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="border-border bg-muted/30 mt-8 rounded-xl border p-6 text-center text-sm">
            {t("empty")}
          </p>
        )}

        {cities.length > 1 ? (
          <section className="mt-14">
            <h2 className="text-foreground text-xl font-bold">{t("byCity")}</h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {cities
                .filter((c) => slugify(c) !== city)
                .map((c) => (
                  <li key={c}>
                    <Link
                      href={`/ish/${category}/${slugify(c)}`}
                      className="border-border bg-card hover:border-foreground/25 inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors"
                    >
                      {t("titleCategoryCity", {
                        city: placeLabel(locale, c).name,
                        cityIn: placeLabel(locale, c).in,
                        category: label,
                      })}
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        ) : null}

        <section className="mt-14 max-w-3xl">
          <h2 className="text-foreground text-xl font-bold">
            {t("seoBlockTitle", { category: label })}
          </h2>
          <p className="text-muted-foreground mt-3 text-pretty">
            {t("seoBlockBody", { category: label })}
          </p>
        </section>
      </Container>

      <FaqSection heading={faqHeading} items={faqItems} />
    </>
  );
}
