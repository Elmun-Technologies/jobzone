import { ListChecks, Sparkles, Users } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ApplicantFilterBar } from "@/components/employer/applicant-filter-bar";
import { PriorityBadge } from "@/components/employer/priority-badge";
import { StatusSelect } from "@/components/employer/status-select";
import { MessageButton } from "@/components/chat/message-button";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/states";
import { applyApplicantView, readApplicantView } from "@/lib/applicant-filters";
import {
  getJobScreeningConfig,
  getScreeningQuota,
} from "@/lib/data/ai-screening";
import { getMyCompany } from "@/lib/data/employer";
import { getApplicantFacets } from "@/lib/data/employer-plan";
import {
  getJobApplicants,
  getJobTitleAndCompany,
} from "@/lib/data/employer-applicants";
import { requireEmployer } from "@/lib/auth/require-employer";
import { formatDate } from "@/lib/format";
import { screeningAnswerText } from "@/lib/screening-answer";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

// Auth/session-dependent, per-request. Without this the page can be
// full-route-cached (getCurrentUser swallows cookies() so Next never sees
// the dynamic signal) and one visitor's render could be served to another.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "employer" });
  return { title: t("applicants"), robots: { index: false } };
}

export default async function JobApplicantsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ f?: string | string[]; sort?: string | string[] }>;
}) {
  const { locale, id } = await params;
  const view = readApplicantView(await searchParams);
  setRequestLocale(locale);
  await requireEmployer(locale);

  const company = await getMyCompany();
  if (!company) redirect(`/${locale}/employer/onboarding`);

  const job = await getJobTitleAndCompany(id);
  if (!job || job.companyId !== company.id) notFound();

  const t = await getTranslations("employer");
  const tApply = await getTranslations("apply");
  const [all, facets, screeningQuota, screeningConfig] = await Promise.all([
    getJobApplicants(id),
    getApplicantFacets(id),
    getScreeningQuota(),
    getJobScreeningConfig(id),
  ]);
  // Shown while the service is on, and for a vacancy that already has results
  // even if it was switched off since.
  const showScreening = screeningQuota.enabled || screeningConfig !== null;
  const newCount = all.filter((a) => a.status === "submitted").length;
  const applicants = applyApplicantView(all, facets, view);
  const hasQuestions = Object.keys(job.questionLabels).length > 0;
  const sortAvailable =
    facets !== null &&
    [...facets.values()].some((f) => f.screeningScore !== null);
  const basePath = `/employer/jobs/${id}/applicants`;

  return (
    <Container className="max-w-3xl py-10">
      <p className="text-muted-foreground text-sm">{t("applicants")}</p>
      <h1 className="text-foreground mb-2 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {job.title}
      </h1>
      {all.length > 0 ? (
        <p className="text-muted-foreground mb-4 text-sm">
          {t("applicantsCount", { count: all.length })}
          {newCount > 0 ? ` · ${t("newApplicants", { count: newCount })}` : ""}
        </p>
      ) : null}

      {/* Beyond who applied — proactively surface open-to-work seekers the
          algorithm matched to this vacancy. */}
      {job.canHunt ? (
        <Link
          href={`/employer/jobs/${id}/matches`}
          className="border-primary/40 bg-accent text-accent-foreground hover:border-primary mb-6 flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition-colors"
        >
          <span className="flex items-center gap-2">
            <Sparkles className="text-primary-ink size-4" />
            {t("recommendedCandidates")}
          </span>
          <span aria-hidden>→</span>
        </Link>
      ) : null}

      {showScreening ? (
        <Link
          href={`/employer/jobs/${id}/screening`}
          className="border-border bg-card text-foreground hover:border-foreground/25 -mt-3 mb-6 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm transition-colors"
        >
          <span className="flex min-w-0 items-center gap-2">
            <ListChecks className="text-primary-ink size-4 shrink-0" />
            <span className="min-w-0">
              <span className="font-medium">{t("aiScreeningLink")}</span>
              <span className="text-muted-foreground">
                {" · "}
                {t("aiScreeningLinkHint")}
              </span>
            </span>
          </span>
          <span aria-hidden>→</span>
        </Link>
      ) : null}

      {all.length > 0 ? (
        <ApplicantFilterBar
          basePath={basePath}
          view={view}
          filtersAvailable={facets !== null}
          sortAvailable={sortAvailable}
          hasQuestions={hasQuestions}
        />
      ) : null}

      {all.length > 0 && applicants.length < all.length ? (
        <p className="text-muted-foreground -mt-3 mb-4 text-sm">
          {t("filtersShown", { shown: applicants.length, total: all.length })}
          {" · "}
          <Link href={basePath} className="text-primary-ink hover:underline">
            {t("filtersReset")}
          </Link>
        </p>
      ) : null}

      {all.length > 0 && applicants.length === 0 ? (
        <EmptyState icon={<Users />} title={t("filtersNone")} />
      ) : applicants.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={t("noApplicants")}
          description={t("noApplicantsHint")}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link
                href={`/employer/jobs/${id}/share`}
                className={cn(buttonVariants({ variant: "ink", size: "sm" }))}
              >
                {t("promoteShare")}
              </Link>
              <Link
                href={`/jobs/${id}`}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                )}
              >
                {t("viewPublicListing")}
              </Link>
            </div>
          }
        />
      ) : (
        <ul className="space-y-4">
          {applicants.map((a) => (
            <li
              key={a.applicationId}
              className="border-border bg-card rounded-xl border p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 gap-3">
                  {a.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={a.avatarUrl}
                      alt={a.name}
                      width={44}
                      height={44}
                      className="size-11 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <div className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background flex size-11 shrink-0 items-center justify-center rounded-full font-bold">
                      {a.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <Link
                      href={`/employer/jobs/${id}/applicants/${a.applicationId}`}
                      className="text-foreground hover:text-primary-ink block truncate font-semibold hover:underline"
                    >
                      {a.name}
                    </Link>
                    {a.priority ? <PriorityBadge /> : null}
                    {a.headline ? (
                      <p className="text-muted-foreground truncate text-sm">
                        {a.headline}
                      </p>
                    ) : null}
                    {a.appliedAt ? (
                      <p className="text-muted-foreground text-xs">
                        {formatDate(a.appliedAt)}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <StatusSelect
                    key={`${a.applicationId}:${a.status}`}
                    applicationId={a.applicationId}
                    initial={a.status}
                  />
                  <MessageButton profileId={a.applicantId} />
                </div>
              </div>

              {a.coverLetter ? (
                <p className="border-border text-muted-foreground mt-3 border-t pt-3 text-sm whitespace-pre-wrap">
                  {a.coverLetter}
                </p>
              ) : null}

              {Object.keys(a.answers).length > 0 ? (
                <ul className="border-border mt-3 space-y-2 border-t pt-3 text-sm">
                  {Object.entries(a.answers).map(([key, value]) => (
                    <li key={key}>
                      {job.questionLabels[key] ? (
                        <p className="text-muted-foreground text-xs">
                          {job.questionLabels[key]}
                        </p>
                      ) : null}
                      <p className="text-foreground">
                        {screeningAnswerText(
                          value,
                          tApply("yes"),
                          tApply("no"),
                        )}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : null}

              <div className="mt-3">
                <Link
                  href={`/employer/jobs/${id}/applicants/${a.applicationId}`}
                  className="text-primary-ink text-sm font-medium hover:underline"
                >
                  {t("viewResume")} →
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}
