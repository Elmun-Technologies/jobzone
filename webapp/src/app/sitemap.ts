import type { MetadataRoute } from "next";

import { routing } from "@/i18n/routing";
import { getCategories } from "@/lib/data/categories";
import { getSitemapCompanies } from "@/lib/data/companies";
import { getSubscriptionSettings } from "@/lib/data/subscriptions";
import { getAllJobsForSitemap } from "@/lib/data/jobs";
import { regionNames } from "@/lib/data/regions";
import {
  landingPlaces,
  MIN_LANDING_JOBS,
  regionOfJob,
} from "@/lib/landing-places";
import { companyIndexable, siteUrl } from "@/lib/seo";
import { slugify } from "@/lib/slug";

/**
 * Full-graph sitemap: every public page × every locale, with hreflang
 * `alternates.languages` on each entry so Google reads all three copies as
 * one canonical piece of content and stops treating localized siblings as
 * duplicates.
 *
 * Contents per canonical URL:
 *
 * - Static pages   — /, /jobs, /companies, /explore, /telegram, and
 *                    /tariflar while subscriptions are on (the page is
 *                    noindex while they are off, so it is left out then)
 * - Landing pages  — /ish/[category] × N categories (long-tail queries)
 *                  — /ish/[category]/[place] for each trade × city and
 *                    trade × viloyat with enough open vacancies
 * - Every open job — /jobs/[id] with `lastModified` from `postedAt`
 * - Companies      — /companies/[id] for a company with an open vacancy
 *                    (among the jobs read here) or an "about" text,
 *                    never the card of an import channel
 *
 * All URLs use the origin returned by siteUrl() (defaults to
 * https://www.yollla.uz); never a Vercel preview host. Every open job and
 * company is read (readAllPages), up to a cap under the spec's 50 000 URLs.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const [categories, jobs, companies, subscriptions] = await Promise.all([
    getCategories(),
    getAllJobsForSitemap(),
    getSitemapCompanies(),
    getSubscriptionSettings(),
  ]);

  const entries: MetadataRoute.Sitemap = [];

  // Emit one canonical entry per (path, defaultLocale) and pack the other
  // locales into alternates.languages — Google prefers this shape over three
  // separate <url> entries per path, and it keeps the sitemap compact.
  const push = (
    path: string,
    opts: {
      changeFrequency?: MetadataRoute.Sitemap[number]["changeFrequency"];
      priority?: number;
      lastModified?: string | Date;
    } = {},
  ) => {
    const languages: Record<string, string> = {};
    for (const loc of routing.locales) {
      languages[loc] = `${base}/${loc}${path}`;
    }
    entries.push({
      url: `${base}/${routing.defaultLocale}${path}`,
      changeFrequency: opts.changeFrequency,
      priority: opts.priority,
      lastModified: opts.lastModified,
      alternates: { languages },
    });
  };

  // Static pages — priority reflects business importance for organic search.
  push("", { changeFrequency: "daily", priority: 1 });
  push("/jobs", { changeFrequency: "hourly", priority: 0.9 });
  push("/explore", { changeFrequency: "hourly", priority: 0.8 });
  push("/companies", { changeFrequency: "weekly", priority: 0.7 });
  push("/telegram", { changeFrequency: "weekly", priority: 0.6 });
  if (subscriptions.enabled) {
    push("/tariflar", { changeFrequency: "weekly", priority: 0.6 });
  }

  // The freshest postedAt per category, so each landing entry carries a fair
  // `lastmod`; and the category × place pages that actually have vacancies
  // (landingPlaces) — never the full category × city product, most of which
  // would be empty pages.
  const catLastmod = new Map<string, string>();
  const busyCategories = new Set<string>();
  const busyRegions = new Set<string>();
  for (const j of jobs) {
    // Work paid by the day is listed in its own section, not on landings.
    if (j.salaryPeriod === "day") continue;
    const region = regionOfJob(j);
    if (region) busyRegions.add(region);
    if (j.categoryName) busyCategories.add(j.categoryName);
    if (!j.postedAt || !j.categoryName) continue;
    const prev = catLastmod.get(j.categoryName);
    if (!prev || Date.parse(j.postedAt) > Date.parse(prev))
      catLastmod.set(j.categoryName, j.postedAt);
  }
  const places = landingPlaces(jobs);

  // Region hubs — "all the work in this viloyat", the way people search a
  // place before a trade. High priority: each one is the entry point to the
  // whole category x city set beneath it.
  // Only places and trades with an open vacancy: an empty landing page is
  // marked noindex (it would be thin content), so listing it here would
  // contradict that.
  for (const region of regionNames()) {
    if (!busyRegions.has(region)) continue;
    push(`/hudud/${slugify(region)}`, {
      changeFrequency: "daily",
      priority: 0.85,
    });
  }

  // SEO landing pages — every category, then category × city. These are the
  // long-tail funnels ("kassir ishi", "toshkentda kassir ishi") and matter
  // most for organic acquisition, so priority sits between static and jobs.
  for (const cat of categories) {
    if (!busyCategories.has(cat.name)) continue;
    push(`/ish/${cat.slug}`, {
      changeFrequency: "daily",
      priority: 0.8,
      lastModified: catLastmod.get(cat.name),
    });
    for (const [key, { count, lastmod }] of places) {
      if (count < MIN_LANDING_JOBS) continue;
      const [categoryName, placeSlug] = key.split("\n");
      if (categoryName !== cat.name) continue;
      push(`/ish/${cat.slug}/${placeSlug}`, {
        changeFrequency: "daily",
        priority: 0.75,
        lastModified: lastmod ?? undefined,
      });
    }
  }

  // Individual open jobs — high priority because they carry JobPosting
  // schema (Google Jobs eligibility) and lastMod tracks postedAt.
  for (const job of jobs) {
    push(`/jobs/${job.id}`, {
      changeFrequency: "daily",
      priority: 0.7,
      lastModified: job.postedAt ?? undefined,
    });
  }

  // Company pages — thin content compared with jobs; priority tuned down.
  // A bare profile (no "about", nothing open) renders noindex: leave it out.
  const hiring = new Set<string>();
  for (const job of jobs) if (job.companyId) hiring.add(job.companyId);
  // The card of an import channel, which is not an employer, is left out too.
  for (const { id, hasAbout, isImportSource } of companies) {
    if (!companyIndexable(hasAbout, hiring.has(id) ? 1 : 0, isImportSource))
      continue;
    push(`/companies/${id}`, {
      changeFrequency: "weekly",
      priority: 0.5,
    });
  }

  return entries;
}
