import type { Metadata } from "next";

import { routing } from "@/i18n/routing";
import { regionOfJob } from "@/lib/landing-places";
import type { Company, CompanyWithJobs, Job } from "@/lib/data/types";
import { isUnnamedEmployer } from "@/lib/pay-estimate";
import { richTextToHtml } from "@/lib/rich-text-html";
import { withoutApostrophes } from "@/lib/search-term";

/** Canonical site origin, e.g. https://www.yollla.uz (no trailing slash).
 * Every absolute URL the crawler sees — metadataBase, canonical, og:url,
 * sitemap entries, robots' Sitemap: line — resolves through this one call, so
 * a domain change is a single-file swap. Vercel Production/Preview MUST set
 * NEXT_PUBLIC_SITE_URL for the correct origin; the default is the brand
 * apex used at launch and is what the sitemap serves when the env is unset. */
/**
 * `robots` for a listing landing page: an empty one (no open vacancy yet) is
 * kept out of the index — search engines read a page of nothing as thin
 * content — but its links are still followed. It opens normally for people
 * and becomes indexable as soon as it has `min` vacancies.
 */
export function landingRobots(count: number, min = 1): Metadata["robots"] {
  return count >= min ? undefined : { index: false, follow: true };
}

/**
 * Whether a company profile is worth indexing: it has an open vacancy or
 * says something about itself. A bare name with nothing open is thin
 * content; the sitemap leaves it out and the page renders noindex, follow
 * until either changes.
 *
 * A card named after the channel an advert was imported from is never
 * indexed: the channel is not the employer, and its vacancies have their own
 * pages. People still open it, and its links are followed.
 */
export function companyIndexable(
  hasAbout: boolean,
  openJobs: number,
  isImportSource = false,
): boolean {
  return !isImportSource && (hasAbout || openJobs > 0);
}

/** Free text as a meta description: one line, at most 155 characters
 * (cut with an ellipsis), or null when it says nothing. */
export function metaDescription(
  text: string | null | undefined,
): string | null {
  const line = (text ?? "").replace(/\s+/g, " ").trim();
  if (!line) return null;
  return line.length > 155 ? `${line.slice(0, 154).trimEnd()}…` : line;
}

/** Open Graph locale per site locale. */
export const OG_LOCALE: Record<string, string> = {
  uz: "uz_UZ",
  ru: "ru_RU",
  en: "en_US",
};

/**
 * `openGraph` + `twitter` for a page, complete.
 *
 * Next merges metadata shallowly: a page that sets its own `openGraph`
 * replaces the layout's whole object — site name, locale and its
 * alternates go with it — and a page that sets none is shared under the
 * site's generic title. So every public page builds both here, from its
 * own title and description. `path` is the one `localeAlternates` takes;
 * null (the layout's defaults) leaves `og:url` out, so a page that sets
 * nothing is never shared as the home page. Images come from the
 * `opengraph-image` files: the site's card from `[locale]/opengraph-image`,
 * named here because a page's own `openGraph` would otherwise drop it. A
 * segment with its own image file (a vacancy) passes `ownImage`, or the
 * named site card would win over it.
 */
export function socialMetadata(
  locale: string,
  path: string | null,
  title: string,
  description: string,
  { ownImage = false }: { ownImage?: boolean } = {},
): Pick<Metadata, "openGraph" | "twitter"> {
  const primary = OG_LOCALE[locale] ?? OG_LOCALE.uz;
  // A key set to undefined still replaces what the layout's image file
  // gives, so the image is spread in only when there is one to name.
  const image =
    path === null || ownImage
      ? {}
      : {
          images: [
            {
              url: `/${locale}/opengraph-image`,
              width: 1200,
              height: 630,
              alt: "Yolla",
            },
          ],
        };
  return {
    openGraph: {
      type: "website",
      siteName: "Yolla",
      title,
      description,
      ...(path === null
        ? {}
        : { url: `${siteUrl()}/${locale}${path ? `/${path}` : ""}` }),
      locale: primary,
      alternateLocale: Object.values(OG_LOCALE).filter((l) => l !== primary),
      ...image,
    },
    twitter: { card: "summary_large_image", title, description, ...image },
  };
}

export function siteUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ??
    "https://www.yollla.uz"
  );
}

const EMPLOYMENT_TYPE: Record<string, string> = {
  full_time: "FULL_TIME",
  part_time: "PART_TIME",
  contract: "CONTRACTOR",
  temporary: "TEMPORARY",
  internship: "INTERN",
  rotational: "OTHER",
};

const SALARY_UNIT: Record<string, string> = {
  hour: "HOUR",
  day: "DAY",
  week: "WEEK",
  month: "MONTH",
  year: "YEAR",
};

/** Section headings for the JobPosting description, in the page's language. */
export interface JobSectionLabels {
  responsibilities: string;
  requirements: string;
  benefits: string;
}

const ENGLISH_LABELS: JobSectionLabels = {
  responsibilities: "Responsibilities",
  requirements: "Requirements",
  benefits: "Benefits",
};

function descriptionHtml(job: Job, labels: JobSectionLabels): string {
  const section = (title: string, body: string | null | undefined) =>
    body ? `<h3>${escapeHeading(title)}</h3>${richTextToHtml(body)}` : "";
  const html = [
    job.description ? richTextToHtml(job.description) : "",
    section(labels.responsibilities, job.responsibilities),
    section(labels.requirements, job.requirements),
    section(labels.benefits, job.benefits),
  ].join("");
  return html || `<p>${escapeHeading(job.title)}</p>`;
}

function escapeHeading(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// `jobs.country` is free text (usually empty, meaning Uzbekistan). Google
// asks for an ISO 3166-1 alpha-2 code; the names people actually type for
// the countries Uzbek workers go to map to theirs, anything else is passed on
// as written (a country name is still accepted).
const COUNTRY_CODES: Record<string, string> = {
  ozbekiston: "UZ",
  uzbekistan: "UZ",
  узбекистан: "UZ",
  rossiya: "RU",
  russia: "RU",
  россия: "RU",
  qozogiston: "KZ",
  kazakhstan: "KZ",
  казахстан: "KZ",
  koreya: "KR",
  "janubiy koreya": "KR",
  "south korea": "KR",
  korea: "KR",
  корея: "KR",
  "южная корея": "KR",
  turkiya: "TR",
  turkey: "TR",
  turkiye: "TR",
  турция: "TR",
  baa: "AE",
  uae: "AE",
  "united arab emirates": "AE",
  оаэ: "AE",
  polsha: "PL",
  poland: "PL",
  польша: "PL",
  germaniya: "DE",
  germany: "DE",
  германия: "DE",
  "buyuk britaniya": "GB",
  "united kingdom": "GB",
  uk: "GB",
  великобритания: "GB",
  yaponiya: "JP",
  japan: "JP",
  япония: "JP",
  aqsh: "US",
  usa: "US",
  "united states": "US",
  сша: "US",
};

export function countryCode(raw: string | null | undefined): string {
  const name = (raw ?? "").trim();
  if (!name) return "UZ";
  if (/^[A-Za-z]{2}$/.test(name)) return name.toUpperCase();
  return COUNTRY_CODES[withoutApostrophes(name)] ?? name;
}

/**
 * schema.org JobPosting structured data — makes a job eligible for the Google
 * Jobs widget. Embed via a <script type="application/ld+json"> on the job page.
 */
export function jobPostingJsonLd(
  job: Job,
  labels: JobSectionLabels = ENGLISH_LABELS,
): Record<string, unknown> {
  const data: Record<string, unknown> = {
    "@context": "https://schema.org/",
    "@type": "JobPosting",
    title: job.title,
    description: descriptionHtml(job, labels),
    datePosted: job.postedAt ?? undefined,
    validThrough: job.expiresAt ?? undefined,
    employmentType: (job.jobType && EMPLOYMENT_TYPE[job.jobType]) ?? undefined,
    // Applications are taken on Yolla itself (the apply form / one tap), so
    // Google may show its "Apply directly" label.
    // An imported vacancy (0110) is applied for at its source.
    directApply: !job.sourceUrl,
    identifier: { "@type": "PropertyValue", name: "Yolla", value: job.id },
    hiringOrganization: {
      "@type": "Organization",
      // Google's own word for an employer the advert does not name.
      name: isUnnamedEmployer(job) ? "confidential" : job.companyName,
      logo: job.companyLogoUrl ?? undefined,
    },
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressLocality: job.city ?? undefined,
        addressRegion:
          regionOfJob({
            city: job.city,
            region: null,
            district: null,
            postedAt: null,
            categoryName: null,
          }) ?? undefined,
        addressCountry: countryCode(job.country),
      },
    },
  };

  if (job.workingModel === "remote") {
    data.jobLocationType = "TELECOMMUTE";
    // Google's JobPosting rich result REQUIRES applicantLocationRequirements
    // whenever jobLocationType=TELECOMMUTE — without it the posting is
    // ineligible for the Google Jobs widget entirely. Ship the job's stated
    // country (defaults to UZ, matching jobLocation.addressCountry above).
    data.applicantLocationRequirements = {
      "@type": "Country",
      name: countryCode(job.country),
    };
  }

  // DAY is valid. Shift, task and unknown units have no Google Jobs equivalent.
  const unit = SALARY_UNIT[job.salaryPeriod];
  if (unit && (job.salaryMin != null || job.salaryMax != null)) {
    data.baseSalary = {
      "@type": "MonetaryAmount",
      currency: job.currency,
      value: {
        "@type": "QuantitativeValue",
        minValue: job.salaryMin ?? undefined,
        maxValue: job.salaryMax ?? job.salaryMin ?? undefined,
        unitText: unit,
      },
    };
  }

  return data;
}

/** schema.org Organization structured data for a company page. */
export function organizationJsonLd(company: Company): Record<string, unknown> {
  return {
    "@context": "https://schema.org/",
    "@type": "Organization",
    name: company.name,
    logo: company.logoUrl ?? undefined,
    url: company.website ?? undefined,
    description: company.about ?? undefined,
    address: company.headquarters
      ? { "@type": "PostalAddress", addressLocality: company.headquarters }
      : undefined,
  };
}

/** Renders a JSON-LD <script>. Strips undefined via JSON.stringify. */
export function jsonLdScript(data: Record<string, unknown>): string {
  return JSON.stringify(data);
}

/** schema.org Organization for the Yolla brand — cements the "sameAs"
 * knowledge graph link once socials are live and gives Google the logo/URL
 * pair it shows in the search sidebar. Embed once, on the home page.
 *
 * `areaServed` lists every UZ region we cover, and `knowsAbout` names the
 * job domains we're indexed against; both are GEO signals models use to
 * decide whether Yolla is a relevant citation for "job site in Uzbekistan"
 * or "kassir ishi in Toshkent" queries. */
export function orgJsonLd(): Record<string, unknown> {
  const base = siteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Yolla",
    alternateName: ["Yolla.uz", "Yollla", "Yollla.uz"],
    url: base,
    logo: `${base}/icon.svg`,
    description:
      "O'zbekistondagi ishonchli ish bozori — Yolla. Maosh, jadval, masofa va ikki klikda ariza.",
    // Uzbekistan + every oblast + Republic of Karakalpakstan + Tashkent city.
    areaServed: [
      { "@type": "Country", name: "Uzbekistan" },
      { "@type": "City", name: "Toshkent" },
      { "@type": "AdministrativeArea", name: "Andijon viloyati" },
      { "@type": "AdministrativeArea", name: "Buxoro viloyati" },
      { "@type": "AdministrativeArea", name: "Farg'ona viloyati" },
      { "@type": "AdministrativeArea", name: "Jizzax viloyati" },
      { "@type": "AdministrativeArea", name: "Xorazm viloyati" },
      { "@type": "AdministrativeArea", name: "Namangan viloyati" },
      { "@type": "AdministrativeArea", name: "Navoiy viloyati" },
      { "@type": "AdministrativeArea", name: "Qashqadaryo viloyati" },
      { "@type": "AdministrativeArea", name: "Samarqand viloyati" },
      { "@type": "AdministrativeArea", name: "Sirdaryo viloyati" },
      { "@type": "AdministrativeArea", name: "Surxondaryo viloyati" },
      { "@type": "AdministrativeArea", name: "Toshkent viloyati" },
      { "@type": "AdministrativeArea", name: "Qoraqalpog'iston Respublikasi" },
    ],
    knowsAbout: [
      "ish qidirish",
      "vakansiyalar",
      "работа в Узбекистане",
      "job search",
      "employment",
      "recruitment",
      "blue-collar jobs",
      "mass hiring",
      "Toshkentda ish",
      "Uzbekistan jobs",
    ],
  };
}

/** schema.org CollectionPage — signals to search + AI systems that the
 * page is a curated list-of-items landing (rather than a plain article),
 * scoped to a specific topic (`about`) and geography (`areaServed`).
 * Used on the /ish/[category] and /ish/[category]/[city] landings. */
export function collectionPageJsonLd(input: {
  url: string;
  name: string;
  description: string;
  categoryName: string;
  /** Undefined → country-wide (Uzbekistan). Otherwise a specific city. */
  city?: string;
  inLanguage: string;
  itemCount: number;
  dateModified?: string;
}): Record<string, unknown> {
  const area = input.city
    ? {
        "@type": "City",
        name: input.city,
        containedInPlace: { "@type": "Country", name: "Uzbekistan" },
      }
    : { "@type": "Country", name: "Uzbekistan" };
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": input.url,
    url: input.url,
    name: input.name,
    description: input.description,
    inLanguage: input.inLanguage,
    about: {
      "@type": "Thing",
      name: input.categoryName,
    },
    areaServed: area,
    dateModified: input.dateModified,
    isPartOf: {
      "@type": "WebSite",
      name: "Yolla",
      url: siteUrl(),
    },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: input.itemCount,
    },
  };
}

/** schema.org FAQPage — a Q&A list Google can render as an FAQ rich
 * result and, more importantly today, an LLM can quote verbatim. Every
 * question/answer must also render as visible text on the page (Google's
 * policy; also the reason it works for GEO — models parse what humans
 * see, not just structured data). */
export function faqPageJsonLd(
  items: { question: string; answer: string }[],
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((it) => ({
      "@type": "Question",
      name: it.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: it.answer,
      },
    })),
  };
}

/** schema.org BreadcrumbList — Google renders a friendlier URL breadcrumb
 * in the search result instead of the raw URL when this is present. Each
 * item's URL must be absolute (metadataBase doesn't apply to JSON-LD). */
export function breadcrumbJsonLd(
  items: { name: string; url: string }[],
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

/** schema.org ItemList of JobPosting URLs — the /ish/[category][/city]
 * landing pages carry this so Google understands they are curated jobs
 * indexes, not just plain content pages. Absolute URLs only. */
export function jobsItemListJsonLd(
  jobs: Job[],
  locale: string,
): Record<string, unknown> {
  const base = siteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: jobs.map((j, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${base}/${locale}/jobs/${j.id}`,
      name: j.title,
    })),
  };
}

/** schema.org CollectionPage + ItemList for the company directory. Lists
 * only the companies whose own page is indexable (companyIndexable): pointing
 * search engines at a noindex profile would waste the crawl. Null when none
 * is, so an empty directory carries no list at all. Absolute URLs only. */
export function companiesItemListJsonLd(
  companies: Pick<CompanyWithJobs, "id" | "name" | "about" | "openJobs">[],
  locale: string,
  name: string,
): Record<string, unknown> | null {
  const listed = companies.filter((c) =>
    companyIndexable(metaDescription(c.about) !== null, c.openJobs),
  );
  if (listed.length === 0) return null;
  const base = siteUrl();
  const url = `${base}/${locale}/companies`;
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": url,
    url,
    name,
    inLanguage: locale,
    isPartOf: { "@type": "WebSite", name: "Yolla", url: base },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: listed.length,
      itemListElement: listed.map((c, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${base}/${locale}/companies/${c.id}`,
        name: c.name,
      })),
    },
  };
}

/** schema.org WebSite with a SearchAction — enables the "Sitelinks
 * search box" rich result and tells Google how our site search is called.
 * `search_term_string` maps into ?q= on /jobs, matching the existing form. */
export function websiteJsonLd(locale: string): Record<string, unknown> {
  const base = siteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    url: base,
    name: "Yolla",
    inLanguage: locale,
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${base}/${locale}/jobs?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

/** A locale-prefixed path like "/uz/jobs/abc" — used to build canonical +
 * hreflang alternate URLs from a single input. Empty path → the locale root. */
function localePath(locale: string, path: string): string {
  const clean = path.replace(/^\/+/, "").replace(/\/+$/, "");
  return clean ? `/${locale}/${clean}` : `/${locale}`;
}

/**
 * `alternates` block for a page that has a URL in every supported locale.
 *
 * - `canonical`: the current locale's absolute URL (self-referencing — no
 *   duplicate-content signal to Google when a page is reachable via a
 *   trailing slash, a lowercased path, etc.).
 * - `languages`: uz/ru/en alternates + an `x-default` pointing at the default
 *   locale (uz) — how Google picks the right locale for each searcher.
 *
 * Pass an unprefixed path ("jobs", "companies/abc", "" for root). Every
 * `generateMetadata` in the app should call this so alternates stay in sync
 * as new locales are added.
 */
export function localeAlternates(
  locale: string,
  path: string,
): NonNullable<Metadata["alternates"]> {
  const base = siteUrl();
  const languages: Record<string, string> = {};
  for (const loc of routing.locales) {
    languages[loc] = `${base}${localePath(loc, path)}`;
  }
  languages["x-default"] = `${base}${localePath(routing.defaultLocale, path)}`;
  return {
    canonical: `${base}${localePath(locale, path)}`,
    languages,
  };
}
