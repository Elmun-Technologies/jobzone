import { ListChecks, Star } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { BuyPackButtons } from "@/components/ai-screening/buy-pack-buttons";
import { RecommendationBadge } from "@/components/ai-screening/recommendation-badge";
import {
  ScreeningSettingsForm,
  type TrackOption,
} from "@/components/ai-screening/screening-settings-form";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/states";
import {
  interviewsLeft,
  knownFlags,
  localName,
  resultCounts,
  suggestedTrack,
} from "@/lib/ai-screening";
import { requireEmployer } from "@/lib/auth/require-employer";
import {
  getJobScreeningConfig,
  getJobScreeningResults,
  getScreeningJob,
  getScreeningQuota,
  getScreeningTracks,
} from "@/lib/data/ai-screening";
import { getMyCompany } from "@/lib/data/employer";
import { EMPLOYER_PLANS_HREF } from "@/lib/plan-limit";
import { Link } from "@/i18n/navigation";

// Auth/session-dependent, per-request (see the applicants page).
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "aiScreening" });
  return { title: t("employerTitle"), robots: { index: false } };
}

const card = "border-border bg-card rounded-2xl border p-5";

export default async function JobScreeningPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requireEmployer(locale);

  const company = await getMyCompany();
  if (!company) redirect(`/${locale}/employer/onboarding`);
  const job = await getScreeningJob(id);
  if (!job || job.companyId !== company.id) notFound();

  const t = await getTranslations("aiScreening");
  const [tracks, quota, config, results] = await Promise.all([
    getScreeningTracks(),
    getScreeningQuota(),
    getJobScreeningConfig(id),
    getJobScreeningResults(id),
  ]);

  const trackOptions: TrackOption[] = tracks.map((x) => ({
    code: x.code,
    name: localName(x.name, locale, x.code),
    competencies: x.competencies.map((c) => localName(c.name, locale, c.key)),
    testSize: x.testSize,
    testMinutes: x.testMinutes,
  }));
  const left = interviewsLeft(quota);
  const counts = resultCounts(results);
  const monthLeft =
    quota.monthlyLimit === null
      ? null
      : Math.max(quota.monthlyLimit - quota.used, 0);

  return (
    <Container className="max-w-3xl py-10">
      <p className="text-muted-foreground text-sm">{t("employerTitle")}</p>
      <h1 className="text-foreground mb-2 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em] text-balance">
        {job.title}
      </h1>
      <p className="text-muted-foreground mb-6 max-w-2xl text-sm text-pretty">
        {t("employerLead")}{" "}
        <Link
          href={`/employer/jobs/${id}/applicants`}
          className="text-primary-ink font-medium hover:underline"
        >
          {t("allApplicants")}
        </Link>
      </p>

      {!quota.enabled ? (
        <div className={`${card} mb-6`}>
          <p className="text-foreground text-sm font-semibold">
            {t("offTitle")}
          </p>
          <p className="text-muted-foreground mt-1 text-sm text-pretty">
            {t("offBody")}
          </p>
        </div>
      ) : (
        <div className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
          <section className={card}>
            <h2 className="text-foreground mb-4 text-lg font-semibold">
              {t("settingsTitle")}
            </h2>
            {trackOptions.length > 0 ? (
              <ScreeningSettingsForm
                jobId={id}
                tracks={trackOptions}
                initial={{
                  track:
                    config?.trackCode ??
                    suggestedTrack(tracks, job.categorySlug),
                  enabled: config?.enabled ?? false,
                  shortlistSize: config?.shortlistSize ?? 5,
                }}
              />
            ) : (
              <p className="text-muted-foreground text-sm">{t("noTracks")}</p>
            )}
          </section>

          <section className={card}>
            <h2 className="text-foreground text-lg font-semibold">
              {t("quotaTitle")}
            </h2>
            <p className="text-foreground mt-3 text-3xl font-light tabular-nums">
              {left === null ? "∞" : left}
            </p>
            <p className="text-muted-foreground text-sm">{t("quotaLeft")}</p>
            <dl className="mt-4 space-y-1.5 text-sm">
              {monthLeft !== null ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{t("quotaMonth")}</dt>
                  <dd className="text-foreground tabular-nums">
                    {monthLeft} / {quota.monthlyLimit}
                  </dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t("quotaPacks")}</dt>
                <dd className="text-foreground tabular-nums">
                  {quota.packBalance}
                </dd>
              </div>
            </dl>
            <p className="text-muted-foreground mt-3 text-xs text-pretty">
              {t("quotaHint")}
            </p>
            {quota.packs.length > 0 ? (
              <div className="mt-4">
                <p className="text-foreground mb-2 text-sm font-medium">
                  {t("packsTitle")}
                </p>
                <BuyPackButtons packs={quota.packs} jobId={id} />
              </div>
            ) : null}
            <Link
              href={EMPLOYER_PLANS_HREF}
              className="text-primary-ink mt-4 inline-block text-sm font-medium hover:underline"
            >
              {t("plansLink")} →
            </Link>
          </section>
        </div>
      )}

      <h2 className="text-foreground text-lg font-semibold">
        {t("resultsTitle")}
      </h2>
      {results.length > 0 ? (
        <p className="text-muted-foreground mt-1 mb-4 text-sm">
          {t("resultsCounts", {
            completed: counts.completed,
            inProgress: counts.inProgress,
            notTaken: counts.notTaken,
          })}
        </p>
      ) : null}

      {results.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={<ListChecks />}
            title={t("resultsEmpty")}
            description={t("resultsEmptyHint")}
          />
        </div>
      ) : (
        <ul className="space-y-3">
          {results.map((r) => {
            const name = r.fullName || t("candidate");
            const flags = knownFlags(r.flags);
            const done = r.status === "completed";
            return (
              <li key={r.applicationId} className={card}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${
                        done
                          ? "bg-foreground text-background"
                          : "bg-muted text-muted-foreground"
                      }`}
                      aria-label={
                        r.rank !== null
                          ? t("rankLabel", { rank: r.rank })
                          : undefined
                      }
                    >
                      {r.rank ?? "–"}
                    </span>
                    <div className="min-w-0">
                      <p className="text-foreground truncate font-semibold">
                        {name}
                      </p>
                      <p className="text-muted-foreground text-sm">
                        {done
                          ? [
                              r.testScore !== null
                                ? t("testScore", { score: r.testScore })
                                : null,
                              r.interviewScore !== null
                                ? t("interviewScore", {
                                    score: r.interviewScore,
                                  })
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")
                          : t(`status.${r.status}`)}
                      </p>
                    </div>
                  </div>
                  {done ? (
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="text-foreground text-2xl leading-none font-light tabular-nums">
                        {r.overall ?? "–"}
                      </span>
                      {r.recommendation ? (
                        <RecommendationBadge
                          value={r.recommendation}
                          label={t(`recommendation.${r.recommendation}`)}
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {r.shortlisted ? (
                  <p className="text-foreground mt-3 flex items-center gap-1.5 text-sm font-medium">
                    <Star className="text-primary-ink size-4 fill-current" />
                    {t("shortlisted")}
                  </p>
                ) : null}
                {done && r.summary ? (
                  <p className="text-muted-foreground mt-2 text-sm text-pretty">
                    {r.summary}
                  </p>
                ) : null}
                {flags.length > 0 ? (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {flags.map((f) => (
                      <li
                        key={f}
                        className="bg-muted text-muted-foreground rounded-full px-2.5 py-1 text-xs"
                      >
                        {t(`flag.${f}`)}
                      </li>
                    ))}
                  </ul>
                ) : null}

                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                  {done ? (
                    <Link
                      href={`/employer/jobs/${id}/screening/${r.applicationId}`}
                      className="text-primary-ink py-1 font-medium hover:underline"
                    >
                      {t("viewScorecard")} →
                    </Link>
                  ) : null}
                  <Link
                    href={`/employer/jobs/${id}/applicants/${r.applicationId}`}
                    className="text-primary-ink py-1 font-medium hover:underline"
                  >
                    {t("viewApplication")} →
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-muted-foreground mt-8 text-xs text-pretty">
        {t("disclaimer")}
      </p>
    </Container>
  );
}
