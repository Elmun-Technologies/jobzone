import { Briefcase } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { HighlightButton } from "@/components/employer/highlight-button";
import { JobStatusPill } from "@/components/employer/job-status-pill";
import { buttonVariants } from "@/components/ui/button";
import { Celebrate } from "@/components/ui/celebrate";
import { Container } from "@/components/ui/container";
import { StatusLegend } from "@/components/employer/status-legend";
import { EmptyState } from "@/components/ui/states";
import { JobStatusForm } from "@/components/employer/job-status-form";
import { getMyCompany, getMyJobs } from "@/lib/data/employer";
import { getEmployerQuota } from "@/lib/data/employer-plan";
import { getSubscriptionSettings } from "@/lib/data/subscriptions";
import { EMPLOYER_PLANS_HREF } from "@/lib/plan-limit";
import { isListingPaymentRequired } from "@/lib/data/settings";
import { requireEmployer } from "@/lib/auth/require-employer";
import { formatDate } from "@/lib/format";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const actionBtn =
  "text-sm font-medium rounded-lg border border-border px-3 py-1.5 transition-colors hover:bg-muted";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "employer" });
  return { title: t("myJobs"), robots: { index: false } };
}

// Auth-gated, per-employer page (reads the session via requireEmployer). Render
// per request — getCurrentUser()'s try/catch swallows the cookies() dynamic
// signal, so without this Next.js would prerender one shared, logged-out copy.
export const dynamic = "force-dynamic";

export default async function MyJobsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    posted?: string;
    confirmation?: string;
    updated?: string;
    promoted?: string;
  }>;
}) {
  const { locale } = await params;
  const { posted, updated, promoted, confirmation } = await searchParams;
  setRequestLocale(locale);
  await requireEmployer(locale);

  const company = await getMyCompany();
  if (!company) redirect(`/${locale}/employer/onboarding`);

  const t = await getTranslations("employer");
  // Tier upgrades exist only while listings are paid (0100); otherwise the
  // promote links would lead to a page with nothing to buy.
  const paidListings = await isListingPaymentRequired();
  const [jobs, subs, quota] = await Promise.all([
    getMyJobs(company.id),
    getSubscriptionSettings(),
    getEmployerQuota(),
  ]);
  // Plan highlights exist only while subscriptions are on (0118).
  const canHighlight = subs.enabled;

  const banner =
    posted === "review"
      ? t("status.review")
      : promoted
        ? t("jobPromoted")
        : updated
          ? t("jobUpdated")
          : posted === "draft"
            ? t("draftSaved")
            : posted === "open"
              ? t("jobPosted")
              : null;
  // Right after a job goes LIVE (not a scheduled draft), nudge toward the
  // revenue surface — jobs are ordered newest-first, so jobs[0] is the one
  // that was just published.
  const justPublishedJobId =
    posted === "open" && jobs[0]?.canHunt ? jobs[0].id : undefined;

  return (
    <Container className="max-w-3xl py-10">
      {banner ? (
        <div className="border-primary/40 bg-accent success-pop mb-5 rounded-xl border px-4 py-3">
          {/* Publishing is the employer's payoff and it arrives by redirect,
              so the confirmation carries the sound the tap couldn't. Only for
              a vacancy that actually went live — a saved draft is a
              checkpoint, not an achievement. */}
          {posted === "open" ? (
            <Celebrate kind="publication" id={confirmation} />
          ) : null}
          <p className="text-accent-foreground flex items-center gap-2 text-sm font-medium">
            <span aria-hidden>🎉</span>
            {banner}
          </p>
          {justPublishedJobId ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href={`/employer/jobs/${justPublishedJobId}/matches`}
                className={cn(buttonVariants({ variant: "ink", size: "sm" }))}
              >
                {t("viewMatches")}
              </Link>
              <Link
                href={`/employer/jobs/${justPublishedJobId}/share`}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                )}
              >
                {t("promoteShare")}
              </Link>
              {paidListings ? (
                <Link
                  href={`/employer/jobs/${justPublishedJobId}/promote`}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                  )}
                >
                  {t("promoteThisJob")}
                </Link>
              ) : null}
              <Link
                href={`/jobs/${justPublishedJobId}`}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                )}
              >
                {t("viewPublicListing")}
              </Link>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mb-6 flex items-center justify-between gap-3">
        <h1 className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
          {t("myJobs")}
        </h1>
        <Link
          href="/employer/jobs/new"
          className={cn(buttonVariants({ variant: "ink", size: "sm" }))}
        >
          {t("postJob")}
        </Link>
      </div>

      {jobs.length === 0 ? (
        <EmptyState
          icon={<Briefcase />}
          title={t("noJobs")}
          description={t("noJobsHint")}
        />
      ) : (
        <>
          {canHighlight &&
          quota.brand.quota !== null &&
          quota.brand.quota > 0 ? (
            <p className="text-muted-foreground mb-3 text-sm">
              {t("quotaBrand", {
                used: quota.brand.used,
                quota: quota.brand.quota,
              })}
              {" · "}
              <Link
                href={EMPLOYER_PLANS_HREF}
                className="text-primary-ink font-medium hover:underline"
              >
                {t("quotaMore")}
              </Link>
            </p>
          ) : null}
          <ul className="space-y-3">
            {jobs.map((job) => {
              // An admin takedown (blocked_at, 0038) trumps the row's own status.
              const status = job.blockedAt ? "blocked" : job.status;
              // Owners can't act on an admin-blocked job.
              const canAct = !job.blockedAt;
              return (
                <li
                  key={job.id}
                  className="border-border bg-card rounded-xl border p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <Link
                      href={`/employer/jobs/${job.id}/applicants`}
                      className="min-w-0 flex-1"
                    >
                      <p className="text-foreground hover:text-primary-ink flex items-center gap-2 font-semibold transition-colors">
                        <span className="truncate">{job.title}</span>
                        {job.highlight ? (
                          <span className="bg-accent text-accent-foreground shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold">
                            {job.highlight === "premium"
                              ? t("highlightedPremium")
                              : t("highlightedBrand")}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-muted-foreground text-sm">
                        {t("applicantsCount", { count: job.applicantsCount })}
                        {job.postedAt && status !== "draft"
                          ? ` · ${formatDate(job.postedAt)}`
                          : ""}
                      </p>
                    </Link>
                    <JobStatusPill
                      status={status}
                      label={
                        t.has(`status.${status}`)
                          ? t(`status.${status}`)
                          : status
                      }
                    />
                  </div>
                  {canAct &&
                  (job.status === "review" ||
                    job.status === "declined" ||
                    job.status === "draft" ||
                    job.status === "open" ||
                    job.status === "closed") ? (
                    <div className="border-border mt-3 flex flex-wrap gap-2 border-t pt-3">
                      {job.canHunt ? (
                        <Link
                          href={`/employer/jobs/${job.id}/matches`}
                          prefetch={false}
                          className={cn(
                            actionBtn,
                            "bg-accent text-accent-foreground hover:bg-accent/70",
                          )}
                        >
                          {t("hunt.find")}
                        </Link>
                      ) : null}
                      {job.status === "draft" ? (
                        <JobStatusForm
                          locale={locale}
                          jobId={job.id}
                          action="publish"
                          label={t("publishDraft")}
                          primary
                        />
                      ) : null}
                      {job.status === "open" ? (
                        <JobStatusForm
                          locale={locale}
                          jobId={job.id}
                          action="close"
                          label={t("closeJob")}
                        />
                      ) : null}
                      {job.status === "closed" ? (
                        <JobStatusForm
                          locale={locale}
                          jobId={job.id}
                          action="reopen"
                          label={t("reopenJob")}
                        />
                      ) : null}
                      <Link
                        href={`/employer/jobs/${job.id}/edit`}
                        className={cn(actionBtn, "text-foreground")}
                      >
                        {t("edit")}
                      </Link>
                      {job.status === "open" ? (
                        <Link
                          href={`/employer/jobs/${job.id}/share`}
                          className={cn(actionBtn, "text-foreground")}
                        >
                          {t("promoteShare")}
                        </Link>
                      ) : null}
                      {canHighlight &&
                      job.status === "open" &&
                      job.highlight !== "premium" ? (
                        <HighlightButton
                          jobId={job.id}
                          locale={locale}
                          className={cn(actionBtn, "text-foreground")}
                        />
                      ) : null}
                      {paidListings && job.status === "open" ? (
                        <Link
                          href={`/employer/jobs/${job.id}/promote`}
                          className={cn(actionBtn, "text-foreground")}
                        >
                          {t("promote")}
                        </Link>
                      ) : null}
                      <Link
                        href={`/employer/jobs/${job.id}/applicants`}
                        className={cn(actionBtn, "text-foreground")}
                      >
                        {t("viewApplicants")}
                      </Link>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {jobs.length > 0 ? <StatusLegend className="mt-6" /> : null}
    </Container>
  );
}
