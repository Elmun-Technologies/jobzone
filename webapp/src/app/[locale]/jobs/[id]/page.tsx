import { Insights } from "@/components/hiring/job-insights";
import { ArrowUpRight, BadgeCheck, Check, MapPin, Send } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageEvent } from "@/components/analytics/page-event";
import { ClaimOffer } from "@/components/companies/claim-offer";
import { PremiumEmployerBadge } from "@/components/companies/premium-employer-badge";
import { JobViewBeacon } from "@/components/jobs/job-view-beacon";
import { isPremiumEmployer } from "@/lib/data/employer-plan";
import { EmployerOnly } from "@/components/auth/employer-only";
import { CommuteStrip } from "@/components/commute/commute-strip";
import { InterestView } from "@/components/jobs/interest-view";
import { JsonLd } from "@/components/seo/json-ld";
import { Container } from "@/components/ui/container";
import { ApplyCta } from "@/components/jobs/apply-cta";
import { EarlyAccessNotice } from "@/components/jobs/early-access-notice";
import {
  employerInitial,
  isUnnamedEmployer,
  payEstimateText,
} from "@/lib/pay-estimate";
import { telegramContactHref } from "@/lib/telegram-link";
import { cn } from "@/lib/utils";
import { BookmarkButton } from "@/components/jobs/bookmark-button";
import { PhoneLink } from "@/components/jobs/phone-link";
import { RichText } from "@/components/jobs/rich-text";
import { ShareCreative } from "@/components/jobs/share-creative";
import { ReportButton } from "@/components/reports/report-button";
import { tradePhoto } from "@/lib/categories-meta";
import { categoryNameLabel } from "@/lib/category-label";
import { getCompanyById, isCompanyClaimable } from "@/lib/data/companies";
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
  metaDescription,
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
  const salary = salaryText(job, tj.has(perKey) ? tj(perKey) : null, locale);
  // "Kassir — Toshkent | 4 000 000 so'm | Yolla" — the exact query shape
  // seekers type into Google. City goes right after the job title so the
  // "toshkentda kassir" tail matches; salary joins when we have it. Yolla
  // is appended by the layout template so it isn't duplicated here.
  const titleParts = [job.title, loc, salary].filter(Boolean).join(" — ");
  const title = titleParts || job.title;
  // Description leads with the raw posting when we have one; otherwise a
  // synthesized one liner in the seeker's language stays keyword-rich.
  const description = (
    metaDescription(job.description) ??
    [
      job.title,
      isUnnamedEmployer(job) ? null : job.companyName,
      loc,
      salary,
      schedulePatternLabel(job.schedulePattern),
    ]
      .filter(Boolean)
      .join(" · ")
  ).slice(0, 160);
  return {
    title,
    description,
    alternates: localeAlternates(locale, `jobs/${id}`),
    // The `opengraph-image` file in this segment supplies og:image /
    // twitter:image, so a shared job link renders the vacancy's own card.
    ...socialMetadata(locale, `jobs/${id}`, title, description, {
      ownImage: true,
    }),
  };
}

/** A posting block's head, in the home page's numbered style ("01."). */
function BlockHeading({ index, title }: { index: string; title: string }) {
  return (
    <h2 className="text-foreground mb-4 text-[clamp(1.5rem,2.4vw,2rem)] leading-tight font-light tracking-[-0.04em]">
      <span className="text-muted-foreground mr-2 align-top text-sm font-medium tracking-normal">
        {index}
      </span>
      {title}
    </h2>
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
  const salary = salaryText(job, t.has(perKey) ? t(perKey) : null, locale);
  const photo = tradePhoto(job.categoryName);
  const loc = locationText(job);

  // The job "at a glance" — label and value on one glass chip in the hero
  // (the category is the hero's eyebrow, so it is not repeated here). t.has
  // guards against a legacy enum value, so a stray one degrades to "hidden",
  // not a thrown key.
  const label = (ns: string, v: string | null) =>
    v && t.has(`${ns}.${v}`) ? t(`${ns}.${v}`) : null;
  const glance = [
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
  const [company, premiumEmployer, claimable] = await Promise.all([
    getCompanyById(job.companyId),
    isPremiumEmployer(job.companyId),
    job.sourceUrl ? isCompanyClaimable(job.companyId) : false,
  ]);
  // A job needs the full apply form only when it has a required screening
  // question (the sidebar CTA one-taps otherwise). Guest-first throughout:
  // QuickApplyButton routes an unauthenticated tap to sign-in and back.
  const needsForm =
    job.requireCoverLetter || job.screeningQuestions.some((q) => q.required);
  // Imported vacancies accept direct employer contact only. A missing
  // username must not fall back to the original post or to an application.
  const imported = Boolean(job.sourceUrl);
  const telegram = imported ? telegramContactHref(job.sourceContact) : null;
  const phone = imported ? job.contactPhone : null;
  const hasAction = !imported || Boolean(telegram) || Boolean(phone);
  // Said only when there is nobody to write to or call.
  const contactNote = hasAction ? null : t("noContact");

  const employer = isUnnamedEmployer(job)
    ? t("employerUnnamed")
    : job.companyName;
  const estimate = salary ? null : job.payEstimate;
  const payNote = estimate ? (
    <div className="mt-2 text-sm leading-relaxed">
      <p className="text-foreground font-semibold">
        {t("payUsually", { range: payEstimateText(estimate, locale) })}
      </p>
      <p className="text-muted-foreground text-xs">
        {t(estimate.local ? "payEstimateLocal" : "payEstimateCountry", {
          n: estimate.employers,
        })}
      </p>
    </div>
  ) : null;

  const renderAction = (className: string) => {
    if (!imported) {
      return (
        <ApplyCta
          jobId={id}
          needsForm={needsForm}
          className={className}
          category={job.categoryName}
        />
      );
    }
    if (!telegram) return null;
    return (
      <a
        href={telegram}
        target="_blank"
        rel="noopener noreferrer nofollow ugc"
        className={cn(
          "bg-primary text-primary-foreground hover:bg-primary/90 inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors",
          className,
        )}
      >
        {t("sourceTelegram")}
        <Send className="size-4" aria-hidden />
      </a>
    );
  };

  const tb = await getTranslations("landingPage");
  const base = siteUrl();
  const localePath = `${base}/${locale}`;

  // Section numbers follow what is actually rendered ("01. Ish haqida"), the
  // way the home page counts its blocks, so a missing block leaves no gap.
  let n = 0;
  const next = () => `${String(++n).padStart(2, "0")}.`;
  const sections = [
    { title: t("aboutRole"), body: job.description },
    { title: t("responsibilities"), body: job.responsibilities },
    { title: t("requirements"), body: job.requirements },
    { title: t("benefits"), body: job.benefits },
  ]
    .filter((x): x is { title: string; body: string } => Boolean(x.body))
    .map((x) => ({ ...x, index: next() }));
  const skillsIndex = job.skills.length > 0 ? next() : "";
  const factsIndex = facts.length > 0 ? next() : "";
  const companyMeta = company
    ? [company.industry, company.size, company.headquarters]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <>
      <JsonLd
        data={jobPostingJsonLd(job, {
          responsibilities: t("responsibilities"),
          requirements: t("requirements"),
          benefits: t("benefits"),
        })}
      />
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
      {/* How far from home is asked in the browser (the home point lives
          there); this only counts the view toward "Siz uchun". */}
      <InterestView jobId={id} category={job.categoryName} />
      {job.status === "open" ? <JobViewBeacon jobId={id} /> : null}

      {/* The first screen, in the home hero's language: the trade in a
          full-bleed photo, graded into ink where the type sits; the role in
          big light type; the facts as glass chips; the pay and the one action
          the page exists for in a glass card beside it. */}
      <section className="px-2 pt-2 sm:px-4 sm:pt-3">
        <div className="dark bg-ink text-foreground relative isolate mx-auto w-full max-w-[96rem] overflow-hidden rounded-[2rem] sm:rounded-[2.5rem]">
          {photo ? (
            <Image
              src={photo}
              alt=""
              fill
              preload
              sizes="(max-width: 1536px) 100vw, 1536px"
              className="-z-20 object-cover object-[center_35%]"
            />
          ) : null}
          <div
            aria-hidden
            className="from-background via-background/85 lg:via-background/75 absolute inset-0 -z-10 bg-gradient-to-t to-black/20 lg:bg-gradient-to-r lg:to-black/10"
          />
          <div
            aria-hidden
            className="from-background absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t to-transparent"
          />

          <div
            className={`grid min-w-0 grid-cols-1 gap-6 p-5 sm:p-10 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-end lg:p-14 ${
              photo ? "pt-20 sm:pt-36 lg:pt-48" : "pt-10 sm:pt-14"
            }`}
          >
            <div className="flex min-w-0 flex-col justify-end">
              <span className="text-foreground/85 inline-flex w-fit max-w-full items-center gap-2 rounded-full border border-white/10 bg-black/30 px-3 py-1.5 text-sm font-medium backdrop-blur">
                <span className="relative flex size-2 shrink-0">
                  <span className="bg-primary absolute inline-flex size-full animate-ping rounded-full opacity-75 motion-reduce:hidden" />
                  <span className="bg-primary relative inline-flex size-2 rounded-full" />
                </span>
                <span className="truncate">
                  {categoryNameLabel(locale, job.categoryName) ?? t("heroOpen")}
                </span>
              </span>

              <h1 className="text-foreground mt-6 text-[clamp(2rem,6vw,5.5rem)] leading-[1.05] font-light tracking-[-0.05em] text-balance [overflow-wrap:anywhere]">
                {job.title}
              </h1>

              <div className="mt-5 flex min-w-0 items-center gap-3">
                {job.companyLogoUrl ? (
                  <Image
                    src={job.companyLogoUrl}
                    alt=""
                    width={48}
                    height={48}
                    sizes="48px"
                    className="size-12 shrink-0 rounded-2xl object-cover"
                  />
                ) : (
                  <span className="text-foreground flex size-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-black/40 text-lg font-semibold backdrop-blur">
                    {employerInitial(job)}
                  </span>
                )}
                <div className="min-w-0">
                  <Link
                    href={`/companies/${job.companyId}`}
                    className="text-foreground hover:text-primary-ink inline-flex max-w-full items-center gap-1.5 font-semibold"
                  >
                    <span className="truncate">{employer}</span>
                    {job.companyVerified ? (
                      <BadgeCheck className="text-primary-ink size-4 shrink-0" />
                    ) : null}
                  </Link>
                  {premiumEmployer ? (
                    <PremiumEmployerBadge className="mt-1" />
                  ) : null}
                  {loc ? (
                    <p className="text-foreground/65 flex items-center gap-1 text-sm">
                      <MapPin className="size-3.5 shrink-0" />
                      <span className="truncate">{loc}</span>
                    </p>
                  ) : null}
                </div>
              </div>

              {glance.length + flags.length > 0 ? (
                <ul className="mt-6 flex flex-wrap gap-2">
                  {glance.map((g) => (
                    <li
                      key={g.label}
                      className="inline-flex min-h-9 max-w-full flex-wrap items-center gap-1.5 rounded-full border border-white/12 bg-black/30 px-4 py-1.5 text-sm [overflow-wrap:anywhere] backdrop-blur"
                    >
                      <span className="text-foreground/55">{g.label}</span>
                      <span className="text-foreground font-medium">
                        {g.value}
                      </span>
                    </li>
                  ))}
                  {flags.map((f) => (
                    <li
                      key={f}
                      className="text-foreground inline-flex min-h-9 max-w-full flex-wrap items-center gap-1.5 rounded-full border border-white/12 bg-black/30 px-4 py-1.5 text-sm font-medium [overflow-wrap:anywhere] backdrop-blur"
                    >
                      <Check className="text-primary-ink size-4" aria-hidden />
                      {f}
                    </li>
                  ))}
                </ul>
              ) : null}

              {/* Phones: the pay as the big light figure the home page uses
                  for its stats (the glass card holds it on a wide screen). */}
              <div className="mt-8 lg:hidden">
                <p className="text-foreground/60 text-sm">{t("salary")}</p>
                <p
                  className={
                    salary
                      ? "text-foreground mt-1 text-[clamp(1.75rem,8vw,2.5rem)] leading-tight font-light tracking-[-0.04em] [overflow-wrap:anywhere] tabular-nums"
                      : "text-foreground mt-1 text-2xl font-light"
                  }
                >
                  {salary ? keepFiguresTogether(salary) : t("negotiable")}
                </p>
                {payNote}
              </div>
            </div>

            {/* Wide screens: pay and actions in a glass card over the photo. */}
            <div className="hidden min-w-0 rounded-[1.75rem] border border-white/10 bg-black/45 p-6 backdrop-blur-xl lg:block">
              <p className="text-foreground/60 text-sm">{t("salary")}</p>
              <p className="text-foreground mt-1 text-[clamp(1.75rem,2.6vw,2.5rem)] leading-tight font-light tracking-[-0.04em] [overflow-wrap:anywhere] tabular-nums">
                {salary ? keepFiguresTogether(salary) : t("negotiable")}
              </p>
              {payNote}
              {renderAction("mt-5 mb-2 h-12 w-full text-base")}
              {contactNote ? (
                <p className="text-muted-foreground mt-3 mb-2 text-xs leading-relaxed">
                  {contactNote}
                </p>
              ) : null}
              <BookmarkButton
                jobId={id}
                initial={false}
                category={job.categoryName}
                className={cn(
                  "w-full justify-center",
                  // Only a phone: no button or note above to keep the distance.
                  imported && !telegram && !contactNote && "mt-5",
                )}
              />
              {job.contactPhone ? (
                <PhoneLink
                  phone={job.contactPhone}
                  jobId={job.id}
                  companyId={job.companyId}
                  className="mt-3"
                />
              ) : null}
              <dl className="mt-5 flex gap-8 border-t border-white/10 pt-4">
                {job.postedAt ? (
                  <div className="flex flex-col-reverse">
                    <dt className="text-foreground/55 mt-0.5 text-xs">
                      {t("postedOn")}
                    </dt>
                    <dd className="text-foreground text-lg font-light tabular-nums">
                      {formatDate(job.postedAt)}
                    </dd>
                  </div>
                ) : null}
                {job.applicantsCount > 0 ? (
                  <div className="flex flex-col-reverse">
                    <dt className="text-foreground/55 mt-0.5 text-xs">
                      {t("applicantsStat")}
                    </dt>
                    <dd className="text-foreground text-lg font-light tabular-nums">
                      {job.applicantsCount}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>
          </div>
        </div>
      </section>

      <Container className="px-2 pt-2 pb-3 sm:px-4 sm:pt-3 lg:px-4">
        <div className="grid grid-cols-1 gap-2 sm:gap-3 lg:grid-cols-3">
          {/* The posting itself — one panel, numbered blocks in light type. */}
          <div className="bg-card min-w-0 rounded-[2rem] p-6 sm:p-10 lg:col-span-2 lg:p-12">
            <Insights
              id={job.id}
              currency={job.currency}
              region={job.region}
              daily={job.salaryPeriod === "day"}
              locale={locale}
              unit={t.has(perKey) ? t(perKey) : ""}
            />
            {job.earlyAccessUntil && !imported ? (
              <EarlyAccessNotice until={job.earlyAccessUntil} />
            ) : null}
            {job.lat != null && job.lng != null ? (
              <div className="mb-8">
                <CommuteStrip lat={job.lat} lng={job.lng} />
              </div>
            ) : null}

            {sections.map((sec) => (
              <section key={sec.index} className="mt-10 first:mt-0">
                <BlockHeading index={sec.index} title={sec.title} />
                <RichText text={sec.body} />
              </section>
            ))}

            {job.skills.length > 0 ? (
              <section className="mt-10 first:mt-0">
                <BlockHeading index={skillsIndex} title={t("skills")} />
                <div className="flex flex-wrap gap-2">
                  {job.skills.map((s) => (
                    <span
                      key={s}
                      className="bg-muted text-foreground rounded-full px-4 py-1.5 text-sm"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </section>
            ) : null}

            {facts.length > 0 ? (
              <section className="mt-10 first:mt-0">
                <BlockHeading index={factsIndex} title={t("conditions")} />
                <dl className="bg-muted divide-border divide-y rounded-3xl">
                  {facts.map((f) => (
                    <div
                      key={f.label}
                      className="flex items-start justify-between gap-4 px-5 py-4"
                    >
                      <dt className="text-muted-foreground text-sm">
                        {f.label}
                      </dt>
                      <dd className="text-foreground min-w-0 text-right text-sm font-medium [overflow-wrap:anywhere]">
                        {f.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            {/* Wide screens: after a long posting the hero's button is a
                long way up — close on the same action. Phones have the bar
                pinned above the tab bar. */}
            {hasAction ? (
              <div className="bg-muted mt-12 hidden items-center justify-between gap-6 rounded-3xl p-6 lg:flex">
                <div className="min-w-0">
                  <p className="text-foreground text-2xl font-light tracking-[-0.03em]">
                    {t("closerTitle")}
                  </p>
                  <p className="text-muted-foreground mt-1 text-sm">
                    {salary ? keepFiguresTogether(salary) : t("negotiable")}
                  </p>
                </div>
                <div className="w-56 shrink-0">
                  {renderAction("h-12 w-full text-base")}
                  {phone ? (
                    <PhoneLink
                      phone={phone}
                      jobId={job.id}
                      companyId={job.companyId}
                      className={telegram ? "mt-3" : undefined}
                    />
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          {/* Who is hiring, and the quieter tools. */}
          <aside className="flex min-w-0 flex-col gap-2 sm:gap-3 lg:col-span-1">
            <div className="bg-card rounded-[2rem] p-6 lg:sticky lg:top-24">
              <p className="text-muted-foreground text-sm">
                {t("aboutCompany")}
              </p>
              <div className="mt-4 flex items-center gap-3">
                {company?.logoUrl ? (
                  <Image
                    src={company.logoUrl}
                    alt=""
                    width={56}
                    height={56}
                    sizes="56px"
                    className="size-14 shrink-0 rounded-2xl object-cover"
                  />
                ) : (
                  <span className="bg-muted text-foreground flex size-14 shrink-0 items-center justify-center rounded-2xl text-xl font-semibold">
                    {employerInitial(job)}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-foreground flex items-center gap-1 text-xl leading-tight font-light tracking-[-0.03em]">
                    <span className="truncate">{employer}</span>
                    {job.companyVerified ? (
                      <BadgeCheck className="text-primary-ink size-4 shrink-0" />
                    ) : null}
                  </p>
                  {companyMeta ? (
                    <p className="text-muted-foreground truncate text-xs">
                      {companyMeta}
                    </p>
                  ) : null}
                </div>
              </div>
              {company?.about ? (
                <p className="text-muted-foreground mt-4 line-clamp-5 text-sm leading-relaxed">
                  {company.about}
                </p>
              ) : null}
              <Link
                href={`/companies/${job.companyId}`}
                className="bg-muted text-foreground hover:bg-primary hover:text-primary-foreground mt-5 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-colors"
              >
                {t("viewCompany")}
                <ArrowUpRight className="size-4" />
              </Link>
              {/* Phones: saving and the phone number live here — the hero
                  keeps only the pay, and the bar below holds "apply". */}
              <div className="mt-3 lg:hidden">
                {contactNote ? (
                  <p className="text-muted-foreground mb-3 text-xs leading-relaxed">
                    {contactNote}
                  </p>
                ) : null}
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
                    className="mt-3"
                  />
                ) : null}
                {job.postedAt ? (
                  <p className="text-muted-foreground mt-3 text-center text-xs">
                    {t("postedOn")} {formatDate(job.postedAt)}
                  </p>
                ) : null}
              </div>
            </div>

            {/* Nobody here runs an imported employer yet: its owner may. */}
            {imported ? (
              <ClaimOffer
                companyId={claimable ? job.companyId : null}
                compact
              />
            ) : null}

            {/* Ready-made Instagram Story/Post images + link: an employer
                tool, so a company can advertise a vacancy without paying a
                designer. Guests and job seekers have no use for it. */}
            <EmployerOnly>
              <ShareCreative
                basePath={`/${locale}/jobs/${id}`}
                shareUrl={`${siteUrl()}/${locale}/jobs/${id}`}
                title={job.title}
              />
            </EmployerOnly>

            <div className="flex justify-center py-2">
              <ReportButton targetType="job" targetId={id} />
            </div>
          </aside>
        </div>

        {/* Phones: salary + apply pinned above the tab bar. On a long posting
            the button sat below the whole description, so the one action the
            page exists for was a long scroll away. `data-bottom-bar` makes
            the body reserve its height too (globals.css), so the footer's
            last lines are not left under it at the end of the page. */}
        {hasAction ? (
          <div
            data-bottom-bar
            className="border-border bg-card/95 fixed inset-x-0 bottom-[var(--tabbar)] z-40 flex items-center gap-3 border-t px-4 py-3 backdrop-blur lg:hidden"
          >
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
            {phone ? (
              <div className="flex shrink-0 items-center gap-2">
                <PhoneLink
                  phone={phone}
                  jobId={job.id}
                  companyId={job.companyId}
                  className="bg-primary text-primary-foreground min-h-11 border-transparent px-4"
                />
                {telegram ? (
                  <a
                    href={telegram}
                    target="_blank"
                    rel="noopener noreferrer nofollow ugc"
                    aria-label={t("sourceTelegram")}
                    className="border-border text-foreground grid size-11 shrink-0 place-items-center rounded-full border"
                  >
                    <Send className="size-4" aria-hidden />
                  </a>
                ) : null}
              </div>
            ) : (
              <div className="max-w-[56%] min-w-0">
                {renderAction(
                  "min-h-11 max-w-full px-3 py-2 text-center text-sm",
                )}
              </div>
            )}
          </div>
        ) : null}
      </Container>
    </>
  );
}
