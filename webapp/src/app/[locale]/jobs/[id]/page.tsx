import { BadgeCheck, Check, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageEvent } from "@/components/analytics/page-event";
import { EmployerOnly } from "@/components/auth/employer-only";
import { CommuteStrip } from "@/components/commute/commute-strip";
import { InterestView } from "@/components/jobs/interest-view";
import { JsonLd } from "@/components/seo/json-ld";
import { Container } from "@/components/ui/container";
import { ApplyCta } from "@/components/jobs/apply-cta";
import { BookmarkButton } from "@/components/jobs/bookmark-button";
import { PhoneLink } from "@/components/jobs/phone-link";
import { RichText } from "@/components/jobs/rich-text";
import { ShareCreative } from "@/components/jobs/share-creative";
import { ReportButton } from "@/components/reports/report-button";
import { tradePhoto } from "@/lib/categories-meta";
import { getCompanyById } from "@/lib/data/companies";
import { getPublicJobById } from "@/lib/data/jobs";
import {
  formatDate,
  keepFiguresTogether,
  locationText,
  salaryText,
  schedulePatternLabel,
} from "@/lib/format";
import { Link } from "@/i18n/navigation";
import {
  breadcrumbJsonLd,
  jobPostingJsonLd,
  localeAlternates,
  siteUrl,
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
 * There is no useful list to prebuild: a job board's vacancies are thousands
 * of rows with a shelf life measured in weeks, so building them all would cost
 * a long build to bake pages that expire. Each vacancy is rendered once, on the
 * first visit, and served from the CDN after that; an edit, a close or a boost
 * flushes it through the "jobs" tag. Next needs the export to consider the
 * route prerenderable at all.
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
  const job = await getPublicJobById(id);
  if (!job) {
    const t = await getTranslations({ locale, namespace: "common" });
    return { title: t("notFound") };
  }
  const loc = locationText(job);
  const tj = await getTranslations({ locale, namespace: "jobs" });
  const perKey = `per.${job.salaryPeriod}`;
  const salary = salaryText(job, tj.has(perKey) ? tj(perKey) : null);
  // "Kassir — Toshkent | 4 000 000 so'm | Yolla" — the exact query shape
  // seekers type into Google. City goes right after the job title so the
  // "toshkentda kassir" tail matches; salary joins when we have it. Yolla
  // is appended by the layout template so it isn't duplicated here.
  const titleParts = [job.title, loc, salary].filter(Boolean).join(" — ");
  const title = titleParts || job.title;
  // Description leads with the raw posting when we have one; otherwise a
  // synthesized one liner in the seeker's language stays keyword-rich.
  const description = (
    job.description?.slice(0, 155) ??
    [
      job.title,
      job.companyName,
      loc,
      salary,
      schedulePatternLabel(job.schedulePattern),
    ]
      .filter(Boolean)
      .join(" · ")
  ).slice(0, 160);
  const url = `${siteUrl()}/${locale}/jobs/${id}`;
  return {
    title,
    description,
    alternates: localeAlternates(locale, `jobs/${id}`),
    // The `opengraph-image` file in this segment supplies og:image /
    // twitter:image automatically, so a shared job link renders a branded card.
    openGraph: { title, description, url, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

function Section({ title, body }: { title: string; body: string | null }) {
  if (!body) return null;
  return (
    <section className="mt-6">
      <h2 className="text-foreground mb-2 text-lg font-semibold">{title}</h2>
      <RichText text={body} />
    </section>
  );
}

export default async function JobDetailsPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const job = await getPublicJobById(id);
  if (!job) notFound();

  const t = await getTranslations("jobs");
  // `per.*` covers the known periods only; anything else degrades to a bare
  // amount rather than throwing on a missing key.
  const perKey = `per.${job.salaryPeriod}`;
  const salary = salaryText(job, t.has(perKey) ? t(perKey) : null);
  const photo = tradePhoto(job.categoryName);
  const loc = locationText(job);

  // The job "at a glance": what it is, where, how much experience, which
  // schedule — label over value, a quiet grid. t.has guards against a legacy
  // enum value, so a stray one degrades to "hidden", not a thrown key.
  const label = (ns: string, v: string | null) =>
    v && t.has(`${ns}.${v}`) ? t(`${ns}.${v}`) : null;
  const glance = [
    { label: t("category"), value: job.categoryName },
    { label: t("jobType"), value: label("type", job.jobType) },
    { label: t("workingModel"), value: label("model", job.workingModel) },
    { label: t("experience"), value: label("exp", job.experienceLevel) },
    {
      label: t("schedule"),
      value:
        job.schedulePattern &&
        (schedulePatternLabel(job.schedulePattern) ?? t("scheduleCustom")),
    },
  ].filter((g): g is { label: string; value: string } => Boolean(g.value));
  // Shift and accessibility facts: plain ticks under the grid.
  const flags = [
    job.nightShift && t("nightShift"),
    job.womenFriendly && t("womenFriendly"),
    job.disabilityFriendly && t("disabilityFriendly"),
  ].filter(Boolean) as string[];
  // "Conditions" fact rows (label → value).
  const facts: { label: string; value: string }[] = [];
  if (job.formalization)
    facts.push({
      label: t("formalization"),
      value: t(`formValues.${job.formalization}`),
    });
  if (job.educationRequired)
    facts.push({
      label: t("education"),
      value: t(`eduValues.${job.educationRequired}`),
    });
  if (job.workHours)
    facts.push({ label: t("workHours"), value: job.workHours });
  if (job.salaryMin != null || job.salaryMax != null)
    facts.push({
      label: t("salaryBasis"),
      value: job.salaryGross ? t("gross") : t("net"),
    });
  if (job.driverLicenses.length)
    facts.push({
      label: t("driverLicense"),
      value: job.driverLicenses.join(", "),
    });
  if (job.languages.length)
    facts.push({
      label: t("requiredLanguages"),
      value: job.languages
        .map((l) => {
          const name = t.has(`langNames.${l.code}`)
            ? t(`langNames.${l.code}`)
            : l.code.toUpperCase();
          const lvl =
            l.level === "native" ? t("langLevelNative") : l.level.toUpperCase();
          return lvl ? `${name} · ${lvl}` : name;
        })
        .join(", "),
    });

  // Everything this page needs from the server is the same for every visitor.
  // Whether *you* already applied, saved it, or are an employer is asked in
  // the browser (ApplyCta / BookmarkButton / EmployerOnly) — that is what
  // keeps the site's largest indexable surface prerenderable.
  const company = await getCompanyById(job.companyId);
  // A job needs the full apply form only when it has a required screening
  // question (the sidebar CTA one-taps otherwise). Guest-first throughout:
  // QuickApplyButton routes an unauthenticated tap to sign-in and back.
  const needsForm =
    job.requireCoverLetter || job.screeningQuestions.some((q) => q.required);

  const tb = await getTranslations("landingPage");
  const base = siteUrl();
  const localePath = `${base}/${locale}`;

  return (
    <Container className="px-2 pt-2 pb-24 sm:px-4 sm:pt-3 lg:px-4 lg:pb-3">
      <JsonLd data={jobPostingJsonLd(job)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: tb("breadcrumbHome"), url: localePath },
          { name: tb("breadcrumbJobs"), url: `${localePath}/jobs` },
          { name: job.title, url: `${localePath}/jobs/${id}` },
        ])}
      />
      <PageEvent
        name="job_view"
        props={{
          job_id: job.id,
          company_id: job.companyId,
          category: job.categoryName ?? null,
          city: job.city ?? null,
          salary_max: job.salaryMax ?? null,
        }}
      />

      <div className="grid grid-cols-1 gap-2 sm:gap-3 lg:grid-cols-3">
        {/* Main column — one white panel on the canvas. */}
        <div
          className={`bg-card relative isolate overflow-hidden rounded-[2rem] p-6 sm:p-10 lg:col-span-2 ${
            photo ? "pt-40 sm:pt-52" : ""
          }`}
        >
          {/* The trade, in a photo: a band across the top of the panel,
              graded into the card where the title begins (the app's job
              page does the same). */}
          {photo ? (
            <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-56 sm:h-72">
              <Image
                src={photo}
                alt=""
                fill
                priority
                sizes="(min-width: 1024px) 66vw, 100vw"
                className="object-cover object-[center_35%]"
              />
              <div className="from-card via-card/60 absolute inset-0 bg-gradient-to-t to-black/10" />
            </div>
          ) : null}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {job.companyLogoUrl ? (
              <Image
                src={job.companyLogoUrl}
                alt={job.companyName}
                width={64}
                height={64}
                // Above-the-fold on the detail page — priority hints
                // the browser to fetch it in the first batch. Fixed 64px
                // slot; one srcset entry is enough.
                priority
                sizes="64px"
                className="size-16 shrink-0 rounded-2xl object-cover"
              />
            ) : (
              <div className="bg-muted text-foreground ring-card flex size-16 shrink-0 items-center justify-center rounded-2xl text-2xl font-bold ring-4">
                {job.companyName.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-foreground text-[clamp(2rem,4vw,3.25rem)] leading-[1.02] font-light tracking-[-0.045em] text-balance">
                {job.title}
              </h1>
              <Link
                href={`/companies/${job.companyId}`}
                className="text-muted-foreground hover:text-primary-ink mt-1 inline-flex items-center gap-1"
              >
                {job.companyName}
                {job.companyVerified ? (
                  <BadgeCheck className="text-primary-ink size-4" />
                ) : null}
              </Link>
              {loc ? (
                <div className="text-muted-foreground mt-1 flex items-center gap-1 text-sm">
                  <MapPin className="size-3.5" />
                  {loc}
                </div>
              ) : null}
            </div>
          </div>

          {/* The pay, under the title on phones (the sidebar holds it on a
              wide screen). */}
          <p
            className={`mt-5 lg:hidden ${
              salary
                ? "text-foreground text-2xl font-extrabold tracking-tight tabular-nums"
                : "text-muted-foreground font-semibold"
            }`}
          >
            {salary ? keepFiguresTogether(salary) : t("negotiable")}
          </p>

          {/* How far from home, and the route there — client-side, since the
              home point lives in the browser. */}
          <InterestView jobId={id} category={job.categoryName} />
          {job.lat != null && job.lng != null ? (
            <div className="mt-4">
              <CommuteStrip lat={job.lat} lng={job.lng} />
            </div>
          ) : null}

          {glance.length ? (
            <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {glance.map((g) => (
                <div key={g.label} className="bg-muted rounded-2xl px-4 py-3">
                  <dt className="text-muted-foreground text-xs">{g.label}</dt>
                  <dd className="text-foreground mt-0.5 font-semibold">
                    {g.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {flags.length ? (
            <ul className="text-foreground mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
              {flags.map((f) => (
                <li key={f} className="inline-flex items-center gap-1.5">
                  <Check className="size-4 shrink-0" aria-hidden />
                  {f}
                </li>
              ))}
            </ul>
          ) : null}

          <Section title={t("aboutRole")} body={job.description} />
          <Section title={t("responsibilities")} body={job.responsibilities} />
          <Section title={t("requirements")} body={job.requirements} />
          <Section title={t("benefits")} body={job.benefits} />

          {job.skills.length > 0 ? (
            <section className="mt-6">
              <h2 className="text-foreground mb-2 text-lg font-semibold">
                {t("skills")}
              </h2>
              <div className="flex flex-wrap gap-2">
                {job.skills.map((s) => (
                  <span
                    key={s}
                    className="bg-muted text-muted-foreground rounded-full px-3 py-1 text-sm"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          {facts.length > 0 ? (
            <section className="mt-6">
              <h2 className="text-foreground mb-2 text-lg font-semibold">
                {t("conditions")}
              </h2>
              <dl className="bg-muted divide-border divide-y rounded-2xl">
                {facts.map((f) => (
                  <div
                    key={f.label}
                    className="flex items-start justify-between gap-4 px-4 py-3"
                  >
                    <dt className="text-muted-foreground text-sm">{f.label}</dt>
                    <dd className="text-foreground text-right text-sm font-medium">
                      {f.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          {/* About the company — the job header only names the company; this
              gives the seeker its story + a path to its other openings, so
              they can judge the employer before applying. */}
          {company && (company.about || company.industry || company.size) ? (
            <section className="mt-8">
              <h2 className="text-foreground mb-2 text-lg font-semibold">
                {t("aboutCompany")}
              </h2>
              <div className="bg-muted rounded-3xl p-5">
                <div className="flex items-center gap-3">
                  {company.logoUrl ? (
                    <Image
                      src={company.logoUrl}
                      alt={company.name}
                      width={48}
                      height={48}
                      sizes="48px"
                      className="size-12 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="bg-card text-foreground flex size-12 shrink-0 items-center justify-center rounded-xl text-lg font-bold">
                      {company.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <Link
                      href={`/companies/${company.id}`}
                      className="text-foreground hover:text-primary-ink flex items-center gap-1 font-semibold"
                    >
                      {company.name}
                      {company.isVerified ? (
                        <BadgeCheck className="text-primary-ink size-4" />
                      ) : null}
                    </Link>
                    {[company.industry, company.size, company.headquarters]
                      .filter(Boolean)
                      .join(" · ") ? (
                      <p className="text-muted-foreground text-xs">
                        {[company.industry, company.size, company.headquarters]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    ) : null}
                  </div>
                </div>
                {company.about ? (
                  <p className="text-muted-foreground mt-3 line-clamp-4 text-sm leading-relaxed">
                    {company.about}
                  </p>
                ) : null}
                <Link
                  href={`/companies/${company.id}`}
                  className="text-primary-ink mt-3 inline-flex text-sm font-semibold hover:underline"
                >
                  {t("viewCompany")}
                </Link>
              </div>
            </section>
          ) : null}
        </div>

        {/* Sidebar */}
        <aside className="lg:col-span-1">
          <div className="bg-card sticky top-24 rounded-[2rem] p-6">
            {/* Pay and apply: phones have both already, in the header and
                the bar pinned above the tab bar. */}
            <div className="hidden lg:block">
              <p className="text-muted-foreground text-sm">{t("salary")}</p>
              <p className="text-foreground mt-1 text-2xl font-bold tracking-tight tabular-nums">
                {salary ? keepFiguresTogether(salary) : t("negotiable")}
              </p>
              <ApplyCta
                jobId={id}
                needsForm={needsForm}
                className="mt-4 mb-2 h-12 w-full text-base"
                category={job.categoryName}
              />
            </div>
            <BookmarkButton
              jobId={id}
              initial={false}
              category={job.categoryName}
              className="w-full justify-center"
            />
            {job.contactPhone ? (
              <PhoneLink
                phone={job.contactPhone}
                jobId={job.id}
                companyId={job.companyId}
              />
            ) : null}
            {job.postedAt ? (
              <p className="text-muted-foreground mt-3 text-center text-xs">
                {t("postedOn")} {formatDate(job.postedAt)}
              </p>
            ) : null}
          </div>

          {/* Ready-made Instagram Story/Post images + link: an employer tool,
              so a company can advertise a vacancy without paying a designer.
              Guests and job seekers have no use for it. */}
          <EmployerOnly>
            <ShareCreative
              basePath={`/${locale}/jobs/${id}`}
              shareUrl={`${siteUrl()}/${locale}/jobs/${id}`}
              title={job.title}
            />
          </EmployerOnly>

          <div className="mt-4 flex justify-center">
            <ReportButton targetType="job" targetId={id} />
          </div>
        </aside>
      </div>

      {/* Phones: salary + apply pinned above the tab bar. On a long posting
          the sidebar's button sat below the whole description, so the one
          action the page exists for was a long scroll away. */}
      <div className="border-border bg-card/95 fixed inset-x-0 bottom-[var(--tabbar)] z-40 flex items-center gap-3 border-t px-4 py-3 backdrop-blur lg:hidden">
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs">{t("salary")}</p>
          {/* Two lines at most, broken between the ends of a range:
              "6 000 000 - 8 0…" hid the number the bar is there to show. */}
          <p className="text-foreground line-clamp-2 text-sm leading-tight font-bold min-[400px]:text-base">
            {salary ? keepFiguresTogether(salary) : t("negotiable")}
          </p>
        </div>
        {/* The button renders full-width by default; boxed here so the
            salary keeps its half of the bar. */}
        <div className="shrink-0">
          <ApplyCta
            jobId={id}
            needsForm={needsForm}
            className="h-11 px-5"
            category={job.categoryName}
          />
        </div>
      </div>
    </Container>
  );
}
