import { BadgeCheck, Globe, MapPin, Star } from "lucide-react";

import { PremiumEmployerBadge } from "@/components/companies/premium-employer-badge";
import { isPremiumEmployer } from "@/lib/data/employer-plan";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { JobCard } from "@/components/jobs/job-card";
import { ReportButton } from "@/components/reports/report-button";
import { JsonLd } from "@/components/seo/json-ld";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import {
  getCompanyById,
  isCompanyClaimable,
  getCompanyJobs,
  getCompanyReviews,
} from "@/lib/data/companies";
import { formatDate } from "@/lib/format";
import {
  breadcrumbJsonLd,
  companyIndexable,
  localeAlternates,
  metaDescription,
  organizationJsonLd,
  siteUrl,
  socialMetadata,
} from "@/lib/seo";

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
 * Rendered on first request and cached from then on — not prebuilt.
 *
 * Everything on this page is the same for every visitor: the profile, the open
 * vacancies and the reviews all come from cached public reads, flushed by the
 * "companies", "jobs" and "reviews" tags. The saved hearts fill in from the
 * browser (SavedJobsProvider), which is what it used to read the session for.
 * Prebuilding is not worth it — a directory of companies is long and mostly
 * unvisited, so each profile is built by its first visitor and served from the
 * CDN after that.
 */
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { locale, id } = await params;
  const company = await getCompanyById(id);
  if (!company) {
    const t = await getTranslations({ locale, namespace: "common" });
    return { title: t("notFound") };
  }
  const [t, jobs] = await Promise.all([
    getTranslations({ locale, namespace: "company" }),
    getCompanyJobs(id),
  ]);
  const about = metaDescription(company.about);
  const description = about ?? t("metaDescription", { name: company.name });
  return {
    title: company.name,
    description,
    robots: companyIndexable(about !== null, jobs.length)
      ? undefined
      : { index: false, follow: true },
    alternates: localeAlternates(locale, `companies/${id}`),
    ...socialMetadata(locale, `companies/${id}`, company.name, description),
  };
}

export default async function CompanyPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [company, premiumEmployer] = await Promise.all([
    getCompanyById(id),
    isPremiumEmployer(id),
  ]);
  if (!company) notFound();

  const t = await getTranslations("company");
  const [jobs, reviews, claimable, tc] = await Promise.all([
    getCompanyJobs(id),
    getCompanyReviews(id),
    isCompanyClaimable(id),
    getTranslations("companyClaim"),
  ]);

  const tb = await getTranslations("landingPage");
  const base = siteUrl();
  const localePath = `${base}/${locale}`;

  return (
    <Container className="py-8">
      <JsonLd data={organizationJsonLd(company)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: tb("breadcrumbHome"), url: localePath },
          { name: t("directoryTitle"), url: `${localePath}/companies` },
          { name: company.name, url: `${localePath}/companies/${id}` },
        ])}
      />

      {/* Header */}
      <div className="flex gap-4">
        {company.logoUrl ? (
          <Image
            src={company.logoUrl}
            alt={company.name}
            width={72}
            height={72}
            priority
            sizes="72px"
            className="size-[72px] shrink-0 rounded-xl object-cover"
          />
        ) : (
          <div className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background flex size-[72px] shrink-0 items-center justify-center rounded-xl text-3xl font-bold">
            {company.name.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-foreground flex items-center gap-2 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
            {company.name}
            {company.isVerified ? (
              <BadgeCheck className="text-primary-ink size-5" />
            ) : null}
            {premiumEmployer ? <PremiumEmployerBadge /> : null}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {[company.industry, company.size].filter(Boolean).join(" · ")}
          </p>
          <div className="text-muted-foreground mt-2 flex flex-wrap gap-4 text-sm">
            {company.headquarters ? (
              <span className="flex items-center gap-1">
                <MapPin className="size-4" />
                {company.headquarters}
              </span>
            ) : null}
            {company.website ? (
              <a
                href={
                  /^https?:\/\//i.test(company.website)
                    ? company.website
                    : `https://${company.website}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary-ink flex items-center gap-1 hover:underline"
              >
                <Globe className="size-4" />
                {t("visitWebsite")}
              </a>
            ) : null}
          </div>
        </div>
      </div>

      {claimable ? (
        <aside className="bg-muted mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
          <div className="max-w-lg">
            <h2 className="text-foreground text-base font-bold">
              {tc("question")}
            </h2>
            <p className="text-muted-foreground mt-1 text-sm">
              {tc("reviewHint")}
            </p>
          </div>
          <Link
            href={{
              pathname: "/employer/onboarding",
              query: { claim: company.id },
            }}
            className={buttonVariants({ variant: "ink", size: "md" })}
          >
            {tc("claim")}
          </Link>
        </aside>
      ) : null}

      {company.about ? (
        <section className="mt-8">
          <h2 className="text-foreground mb-2 text-lg font-semibold">
            {t("about")}
          </h2>
          <p className="text-muted-foreground text-sm leading-relaxed whitespace-pre-wrap">
            {company.about}
          </p>
        </section>
      ) : null}

      <section className="mt-8">
        <h2 className="text-foreground mb-3 text-lg font-semibold">
          {t("openJobs")} ({jobs.length})
        </h2>
        {jobs.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noOpenJobs")}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {jobs.map((job) => (
              <li key={job.id}>
                <JobCard job={job} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-foreground mb-3 text-lg font-semibold">
          {t("reviews")}
        </h2>
        {reviews.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noReviews")}</p>
        ) : (
          <ul className="space-y-3">
            {reviews.map((r) => (
              <li
                key={r.id}
                className="border-border bg-card rounded-xl border p-4"
              >
                <div className="flex items-center gap-1 text-amber-500">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className="size-4"
                      fill={i < r.rating ? "currentColor" : "none"}
                    />
                  ))}
                  {r.createdAt ? (
                    <span className="text-muted-foreground ml-2 text-xs">
                      {formatDate(r.createdAt)}
                    </span>
                  ) : null}
                </div>
                {r.body ? (
                  <p className="text-muted-foreground mt-2 text-sm">{r.body}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-8 flex justify-center">
        <ReportButton targetType="company" targetId={id} />
      </div>
    </Container>
  );
}
