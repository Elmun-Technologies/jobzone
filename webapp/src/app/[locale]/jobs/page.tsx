import { listFilters } from "@/lib/saved-filters";
import { createHash } from "node:crypto";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageEvent } from "@/components/analytics/page-event";
import { LocalAreaPicker } from "@/components/geo/local-area-picker";
import { JobFilters } from "@/components/jobs/job-filters";
import { JobResults } from "@/components/jobs/job-results";
import { JobPayTabs } from "@/components/jobs/job-pay-tabs";
import { JobToolbar } from "@/components/jobs/job-toolbar";
import { Container } from "@/components/ui/container";
import { placeNameLabel } from "@/lib/place-label";
import { categoryNameLabel } from "@/lib/category-label";
import { sanitizeCommute } from "@/lib/commute";
import { getBookmarkedJobIds } from "@/lib/data/bookmarks";
import { getCategoriesWithCounts } from "@/lib/data/categories";
import { getJobListing } from "@/lib/data/jobs";
import { readLocalArea } from "@/lib/local-area-server";
import { canPreferLocal } from "@/lib/local-job-feed";
import { UZ_REGIONS } from "@/lib/uz-regions";
import type { JobQuery } from "@/lib/data/types";
import { groupNumber } from "@/lib/format";
import { localeAlternates, socialMetadata } from "@/lib/seo";

const PAGE_SIZE = 20;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale, namespace: "jobs" });
  const tm = await getTranslations({ locale, namespace: "meta" });
  const pay = await getTranslations({ locale, namespace: "explore.map" });
  const pick = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const category = pick(sp.category);
  const city = pick(sp.city);
  const regionParam = pick(sp.region);
  const region = (UZ_REGIONS as readonly string[]).includes(regionParam ?? "")
    ? regionParam
    : undefined;
  const q = pick(sp.q);
  // Compose a keyword-rich title from the active filters — searchers land on
  // /jobs?category=Kassir&city=Toshkent from a "toshkentda kassir ishi"
  // query, and the tab title should echo it back rather than staying "Ishlar".
  const filterBits = [
    q,
    categoryNameLabel(locale, category),
    placeNameLabel(locale, city),
    placeNameLabel(locale, region),
  ]
    .filter(Boolean)
    .join(" · ");
  const path = pick(sp.pay) === "daily" ? "jobs?pay=daily" : "jobs";
  const section = pick(sp.pay) === "daily" ? pay("daily") : t("title");
  const plain = !filterBits && path === "jobs";
  const title = plain
    ? t("metaTitle")
    : filterBits
      ? `${filterBits} — ${section}`
      : section;
  const description = filterBits
    ? `${filterBits} — ${tm("description")}`
    : t("metaDescription");
  return {
    title,
    description,
    alternates: localeAlternates(locale, path),
    ...socialMetadata(locale, path, title, description),
  };
}

export default async function JobsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const t = await getTranslations("jobs");
  const pay = await getTranslations("explore.map");

  const pick = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const num = (v: string | string[] | undefined) => {
    const n = Number(pick(v));
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  // On/off facets are "1" in the URL; anything else is "not set" (undefined,
  // so the JSON key of the query — and the results remount — stays stable).
  const flag = (v: string | string[] | undefined) =>
    pick(v) === "1" ? true : undefined;

  const query: JobQuery = {
    daily: pick(sp.pay) === "daily" || undefined,
    q: pick(sp.q)?.trim() || undefined,
    category: pick(sp.category)?.trim() || undefined,
    city: pick(sp.city)?.trim() || undefined,
    region: (UZ_REGIONS as readonly string[]).includes(pick(sp.region) ?? "")
      ? pick(sp.region)
      : undefined,
    jobType: pick(sp.jobType),
    workingModel: pick(sp.workingModel),
    experienceLevel: pick(sp.experienceLevel),
    salaryMin: num(sp.salaryMin),
    salaryMax: num(sp.salaryMax),
    savedLists: Object.keys(listFilters(sp)).length
      ? listFilters(sp)
      : undefined,
    currency: pick(sp.currency),
    postedWithin: num(sp.postedWithin),
    schedule: pick(sp.schedule),
    nightShift: flag(sp.night),
    womenFriendly: flag(sp.women),
    disabilityFriendly: flag(sp.disability),
    formal: flag(sp.formal),
    verified: flag(sp.verified),
    salaryShown: flag(sp.salaryShown),
    sort: pick(sp.sort),
    // ?near=41.31,69.28&r=5 — the seeker's coarse home point, put in the URL
    // by the radius chips / "nearest" sort (never their exact point).
    ...sanitizeCommute({ near: pick(sp.near), radiusKm: pick(sp.r) }),
    limit: PAGE_SIZE,
  };

  // Bookmarks and categories do not depend on the area lookup.
  const areaRead = canPreferLocal(query)
    ? readLocalArea()
    : Promise.resolve(null);
  const [area, { jobs, count }, savedIds, categories] = await Promise.all([
    areaRead,
    areaRead.then((selected) => getJobListing(query, selected)),
    getBookmarkedJobIds(),
    getCategoriesWithCounts(query.daily),
  ]);
  const localOrder = Boolean(area && !query.sort);
  // A location-only router.refresh() has the same URL. Reset pagination
  // without putting the cookie or coordinates into a client component key.
  const orderKey = localOrder
    ? createHash("sha256").update(JSON.stringify(area)).digest("hex")
    : "";

  const view = pick(sp.view) === "grid" ? "grid" : "list";
  const title =
    categoryNameLabel(locale, query.category) ??
    (query.daily ? pay("daily") : t("title"));

  // Only fire when the seeker actually searched or filtered — the bare
  // /jobs page load is captured by autocapture (GA/PostHog page views).
  const searched = Boolean(
    query.q ||
    query.category ||
    query.city ||
    query.region ||
    query.jobType ||
    query.schedule ||
    query.formal ||
    query.nightShift ||
    query.womenFriendly,
  );

  return (
    <Container className="px-2 py-2 sm:px-4 sm:py-3 lg:px-4">
      {searched ? (
        <PageEvent
          name="search_performed"
          props={{
            has_query: Boolean(query.q),
            has_category: Boolean(query.category),
            has_location: Boolean(query.city || query.region),
            has_job_type: Boolean(query.jobType),
            results: count,
          }}
        />
      ) : null}
      {/* Title, count and the search first — on every width. Phones used to
          get the filter card above the page title. */}
      <div className="bg-card relative isolate overflow-hidden rounded-[2rem] p-5 sm:p-8">
        {/* The panel's one light source: a faint volt glow off the corner. */}
        <span
          aria-hidden
          className="bg-primary/15 absolute -top-32 -right-24 -z-10 size-96 rounded-full blur-3xl"
        />
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-foreground text-[clamp(2rem,4.4vw,3.5rem)] leading-[1.02] font-light tracking-[-0.045em]">
              {title}
            </h1>
            {/* The results' heading: the cards below are h3s. */}
            <h2
              aria-live="polite"
              className="text-muted-foreground mt-2 inline-flex items-center gap-2 text-sm font-normal"
            >
              {count > 0 ? (
                <span className="relative flex size-2">
                  <span className="bg-primary absolute inline-flex size-full animate-ping rounded-full opacity-75 motion-reduce:hidden" />
                  <span className="bg-primary relative inline-flex size-2 rounded-full" />
                </span>
              ) : null}
              {t("resultsCount", { count: groupNumber(count), num: count })}
            </h2>
          </div>
          <LocalAreaPicker />
        </div>
        <JobPayTabs daily={query.daily === true} />
        <div className="mt-3">
          <JobToolbar
            localEnabled={Boolean(area)}
            categories={categories}
            titles={jobs.map((job) => job.title)}
          />
        </div>
      </div>

      <div className="mt-2 grid gap-2 sm:mt-3 sm:gap-3 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* Filters — under the search on phones (collapsed), the left rail
            on desktop. */}
        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <JobFilters categories={categories} />
        </aside>

        <div className="min-w-0">
          <JobResults
            key={`${JSON.stringify(query)}|${view}|${orderKey}`}
            localOrder={localOrder}
            initial={jobs}
            savedIds={[...savedIds]}
            query={query}
            total={count}
            pageSize={PAGE_SIZE}
            view={view}
            filtered={
              Boolean(query.near && query.sort === "nearest") ||
              Object.entries(query).some(
                ([k, v]) =>
                  !["limit", "sort", "near", "currency", "daily"].includes(k) &&
                  Boolean(v),
              )
            }
          />
        </div>
      </div>
    </Container>
  );
}
