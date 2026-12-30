import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { JobCard } from "@/components/jobs/job-card";
import { FaqSection } from "@/components/seo/faq-section";
import { JsonLd } from "@/components/seo/json-ld";
import { QuickFacts } from "@/components/seo/quick-facts";
import { Container } from "@/components/ui/container";
import { Link } from "@/i18n/navigation";
import { categoryLabel } from "@/lib/category-label";
import { getCategoryBySlug } from "@/lib/data/categories";
import { getPublicJobCount, getPublicJobs } from "@/lib/data/jobs";
import { getProfessionTallies } from "@/lib/data/professions";
import { regionNames } from "@/lib/data/regions";
import { groupNumber, salaryRangeUzsText } from "@/lib/format";
import { latestPostedAt, uzsSalaryRange } from "@/lib/geo-stats";
import { MIN_LANDING_JOBS } from "@/lib/landing-places";
import { landingPlaceLabel } from "@/lib/place-label";
import {
  PROFESSIONS_SEO,
  type Profession,
  professionLabel,
  professionNames,
  professionPath,
} from "@/lib/professions-seo";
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
import { slugify } from "@/lib/slug";
import { tradeGuide } from "@/lib/trade-guides";

/** Enough cards for the ItemList without a slow first byte; the rest is
 * one link away on /jobs with the same search. */
const LANDING_LIMIT = 30;
/** Sideways links to other professions: enough to spread the crawl, few
 * enough to stay a short row. */
const RELATED_LIMIT = 12;

const chip =
  "border-border bg-card hover:border-foreground/25 inline-flex items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors";

type T = Awaited<ReturnType<typeof getTranslations>>;

function heading(
  t: T,
  p: Profession,
  locale: string,
  region: string | null,
): string {
  const names = professionNames(p, locale);
  if (!region) return t("h1", names);
  const place = landingPlaceLabel(locale, region);
  return t("h1In", { ...names, city: place.name, cityIn: place.in });
}

export async function professionMetadata(
  p: Profession,
  locale: string,
  region: string | null,
): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "professionPage" });
  const count = await getPublicJobCount({
    q: p.q,
    region: region ?? undefined,
  });
  const names = professionNames(p, locale);
  const place = region ? landingPlaceLabel(locale, region) : null;
  const args = {
    ...names,
    city: place?.name ?? "",
    cityIn: place?.in ?? "",
    count: groupNumber(count),
    num: count,
  };
  const title = t(place ? "metaTitleIn" : "metaTitle", args);
  const description =
    metaDescription(t(place ? "descriptionIn" : "description", args)) ?? title;
  const path = professionPath(p.slug, region ? slugify(region) : null);
  return {
    title,
    description,
    // As on the other landings: a country page with one vacancy, a region
    // page with as many as a trade × city page needs.
    robots: landingRobots(count, region ? MIN_LANDING_JOBS : 1),
    alternates: localeAlternates(locale, path),
    ...socialMetadata(locale, path, title, description),
  };
}

/**
 * One profession landing, country-wide (`region` null) or in one viloyat.
 *
 * Breadcrumb, H1, intro, quick facts, the newest 30 vacancies, the same
 * profession by region, other professions, what the trade is (its guide),
 * and an FAQ whose answers carry this page's own figures, visible and in
 * FAQPage JSON-LD alike.
 */
export async function ProfessionLanding({
  profession: p,
  locale,
  region,
}: {
  profession: Profession;
  locale: string;
  region: string | null;
}) {
  const t = await getTranslations("professionPage");
  const tl = await getTranslations("landingPage");
  const query = { q: p.q, region: region ?? undefined };

  const [jobs, count, tallies, category] = await Promise.all([
    getPublicJobs({ ...query, limit: LANDING_LIMIT }),
    getPublicJobCount(query),
    getProfessionTallies(),
    p.category ? getCategoryBySlug(p.category) : Promise.resolve(null),
  ]);

  const names = professionNames(p, locale);
  const place = region ? landingPlaceLabel(locale, region) : null;
  const where = { city: place?.name ?? "", cityIn: place?.in ?? "" };
  const name = heading(t, p, locale, region);
  const base = siteUrl();
  const home = `${base}/${locale}`;
  const countryUrl = `${home}/${professionPath(p.slug)}`;
  const canonicalUrl = `${home}/${professionPath(
    p.slug,
    region ? slugify(region) : null,
  )}`;
  const range = uzsSalaryRange(jobs);
  const rangeText = range
    ? salaryRangeUzsText(range.low, range.high, locale)
    : null;
  const updated = latestPostedAt(jobs);
  const guide = p.category ? tradeGuide(locale, p.category) : null;
  const jobsHref = `/jobs?q=${encodeURIComponent(p.q)}${
    region ? `&region=${encodeURIComponent(region)}` : ""
  }`;

  const tally = tallies[p.slug];
  const regions = regionNames()
    .map((r) => ({ region: r, count: tally?.regions[r] ?? 0 }))
    .filter((r) => r.count >= MIN_LANDING_JOBS && r.region !== region)
    .sort((a, b) => b.count - a.count);
  // Same trade first, then the busiest of the rest; only professions with
  // an open vacancy, so no link leads to an empty, noindex page.
  const related = PROFESSIONS_SEO.filter(
    (o) => o.slug !== p.slug && (tallies[o.slug]?.total ?? 0) > 0,
  )
    .sort(
      (a, b) =>
        Number(b.category === p.category && !!p.category) -
          Number(a.category === p.category && !!p.category) ||
        (tallies[b.slug]?.total ?? 0) - (tallies[a.slug]?.total ?? 0),
    )
    .slice(0, RELATED_LIMIT);

  const args = { ...names, ...where, count: groupNumber(count) };
  const faqItems = [
    {
      question: t(place ? "q1In" : "q1", args),
      answer: t(place ? "a1In" : "a1", args),
    },
    {
      question: t("q2", args),
      answer: rangeText
        ? t("a2Range", { ...args, range: rangeText })
        : t("a2None", args),
    },
    { question: t("q3", args), answer: t("a3", args) },
  ];

  const crumbs = [
    { name: tl("breadcrumbHome"), url: home },
    { name: tl("breadcrumbJobs"), url: `${home}/jobs` },
    { name: professionLabel(p, locale), url: countryUrl },
    ...(place ? [{ name: place.name, url: canonicalUrl }] : []),
  ];

  return (
    <>
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <JsonLd
        data={collectionPageJsonLd({
          url: canonicalUrl,
          name,
          description: t(place ? "introIn" : "intro", args),
          categoryName: professionLabel(p, locale),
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
                href={`/${professionPath(p.slug)}`}
                className="hover:text-foreground"
              >
                {professionLabel(p, locale)}
              </Link>
              <span aria-hidden>/</span>
              <span className="text-foreground font-medium">{place.name}</span>
            </>
          ) : (
            <span className="text-foreground font-medium">
              {professionLabel(p, locale)}
            </span>
          )}
        </nav>

        <h1 className="text-foreground text-[clamp(2rem,4vw,3rem)] leading-[1.04] font-light tracking-[-0.045em] text-balance">
          {name}
        </h1>
        <p className="text-muted-foreground mt-3 max-w-2xl text-lg text-pretty">
          {t(place ? "introIn" : "intro", args)}
        </p>

        <QuickFacts
          label={tl("quickFactsLabel")}
          items={[
            { label: tl("factVacancies"), value: groupNumber(count) },
            {
              label: tl("factSalaryRange"),
              value: rangeText ?? tl("factSalaryNa"),
            },
            place
              ? { label: t("factRegion"), value: place.name }
              : {
                  label: t("factRegions"),
                  value:
                    Object.keys(tally?.regions ?? {}).length > 0
                      ? String(Object.keys(tally?.regions ?? {}).length)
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

        {regions.length > 0 ? (
          <section className="mt-14">
            <h2 className="text-foreground text-xl font-bold">
              {t("byRegion")}
            </h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {regions.map((r) => {
                const rp = landingPlaceLabel(locale, r.region);
                return (
                  <li key={r.region}>
                    <Link
                      href={`/${professionPath(p.slug, slugify(r.region))}`}
                      className={chip}
                    >
                      {t("h1In", { ...names, city: rp.name, cityIn: rp.in })}
                      <span className="text-muted-foreground ml-1.5">
                        {groupNumber(r.count)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {related.length > 0 ? (
          <section className="mt-14">
            <h2 className="text-foreground text-xl font-bold">
              {t("related")}
            </h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {related.map((o) => (
                <li key={o.slug}>
                  <Link href={`/${professionPath(o.slug)}`} className={chip}>
                    {professionLabel(o, locale)}
                  </Link>
                </li>
              ))}
              {category ? (
                <li>
                  <Link href={`/ish/${category.slug}`} className={chip}>
                    {t("categoryLink", {
                      category: categoryLabel(locale, category),
                    })}
                  </Link>
                </li>
              ) : null}
            </ul>
          </section>
        ) : null}

        {guide ? (
          <section className="mt-14 max-w-3xl">
            <h2 className="text-foreground text-xl font-bold">
              {t("guideTitle", names)}
            </h2>
            <p className="text-muted-foreground mt-3 text-pretty">
              {guide.summary}
            </p>
            <h3 className="text-foreground mt-6 text-base font-semibold">
              {tl("guideTips")}
            </h3>
            <ul className="text-muted-foreground mt-3 list-disc space-y-1.5 pl-5 text-pretty">
              {guide.tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </section>
        ) : null}
      </Container>

      <FaqSection heading={t("faqHeading", names)} items={faqItems} />
    </>
  );
}
