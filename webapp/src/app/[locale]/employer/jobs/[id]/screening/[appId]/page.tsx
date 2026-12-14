import { Check, X } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { RecommendationBadge } from "@/components/ai-screening/recommendation-badge";
import { Container } from "@/components/ui/container";
import { knownFlags, localName } from "@/lib/ai-screening";
import { requireEmployer } from "@/lib/auth/require-employer";
import {
  getJobScreeningConfig,
  getJobScreeningResults,
  getScreeningDetail,
  getScreeningJob,
  getScreeningTracks,
} from "@/lib/data/ai-screening";
import { getMyCompany } from "@/lib/data/employer";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "aiScreening" });
  return { title: t("scorecardTitle"), robots: { index: false } };
}

const card = "border-border bg-card rounded-2xl border p-5";

export default async function ScreeningScorecardPage({
  params,
}: {
  params: Promise<{ locale: string; id: string; appId: string }>;
}) {
  const { locale, id, appId } = await params;
  setRequestLocale(locale);
  await requireEmployer(locale);

  const company = await getMyCompany();
  if (!company) redirect(`/${locale}/employer/onboarding`);
  const job = await getScreeningJob(id);
  if (!job || job.companyId !== company.id) notFound();

  // The candidate has to be one of this vacancy's: the URL's two ids are
  // checked against each other, not only each against the owner.
  const results = await getJobScreeningResults(id);
  const row = results.find((r) => r.applicationId === appId);
  if (!row) notFound();
  const [detail, tracks, config] = await Promise.all([
    getScreeningDetail(appId),
    getScreeningTracks(),
    getJobScreeningConfig(id),
  ]);
  if (!detail) notFound();

  const t = await getTranslations("aiScreening");
  const track = tracks.find((x) => x.code === config?.trackCode);
  const competencyName = (key: string) =>
    localName(
      track?.competencies.find((c) => c.key === key)?.name ?? {},
      locale,
      key,
    );
  // In the track's order (the stored object has none), unknown keys last.
  const order = (key: string) => {
    const i = track?.competencies.findIndex((c) => c.key === key) ?? -1;
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const scores = [...detail.scores].sort((a, b) => order(a.key) - order(b.key));
  const name = row.fullName || t("candidate");
  const flags = knownFlags(detail.flags);
  const done = detail.status === "completed";

  return (
    <Container className="max-w-3xl py-10">
      <Link
        href={`/employer/jobs/${id}/screening`}
        className="text-muted-foreground hover:text-foreground text-sm"
      >
        ← {t("backToResults")}
      </Link>
      <p className="text-muted-foreground mt-4 text-sm">{job.title}</p>
      <h1 className="text-foreground mb-6 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em] text-balance">
        {name}
      </h1>

      <section className={card}>
        {done ? (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-muted-foreground text-sm">{t("overall")}</p>
                <p className="text-foreground text-5xl leading-none font-light tabular-nums">
                  {detail.overall ?? "–"}
                  <span className="text-muted-foreground text-lg"> / 100</span>
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                {detail.recommendation ? (
                  <RecommendationBadge
                    value={detail.recommendation}
                    label={t(`recommendation.${detail.recommendation}`)}
                  />
                ) : null}
                {row.rank !== null ? (
                  <span className="text-muted-foreground text-sm">
                    {t("rankLabel", { rank: row.rank })}
                    {row.shortlisted ? ` · ${t("shortlisted")}` : ""}
                  </span>
                ) : null}
              </div>
            </div>
            <dl className="border-border mt-5 grid grid-cols-2 gap-4 border-t pt-4 text-sm">
              <div>
                <dt className="text-muted-foreground">{t("testPart")}</dt>
                <dd className="text-foreground text-lg tabular-nums">
                  {detail.testScore ?? "–"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("interviewPart")}</dt>
                <dd className="text-foreground text-lg tabular-nums">
                  {detail.interviewScore ?? "–"}
                </dd>
              </div>
            </dl>
            {detail.summary ? (
              <p className="text-foreground mt-4 text-sm text-pretty">
                {detail.summary}
              </p>
            ) : null}
            {flags.length > 0 ? (
              <ul className="mt-3 space-y-1">
                {flags.map((f) => (
                  <li key={f} className="text-muted-foreground text-sm">
                    • {t(`flagLong.${f}`)}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <p className="text-foreground text-sm font-medium">
            {t(`status.${detail.status}`)}
          </p>
        )}
        <Link
          href={`/employer/jobs/${id}/applicants/${appId}`}
          className="text-primary-ink mt-4 inline-block text-sm font-medium hover:underline"
        >
          {t("viewApplication")} →
        </Link>
      </section>

      {scores.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-foreground mb-3 text-lg font-semibold">
            {t("competenciesTitle")}
          </h2>
          <ul className="space-y-3">
            {scores.map((s) => (
              <li key={s.key} className={card}>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-foreground font-medium">
                    {competencyName(s.key)}
                  </p>
                  <p className="text-foreground shrink-0 tabular-nums">
                    {s.score} / 5
                  </p>
                </div>
                <div
                  className="mt-2 flex gap-1"
                  role="img"
                  aria-label={`${s.score} / 5`}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <span
                      key={n}
                      className={cn(
                        "h-1.5 flex-1 rounded-full",
                        n <= s.score ? "bg-foreground" : "bg-muted",
                      )}
                    />
                  ))}
                </div>
                {s.evidence ? (
                  <p className="text-muted-foreground mt-2 text-sm text-pretty">
                    {s.evidence}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {detail.test.length > 0 && detail.testScore !== null ? (
        <section className="mt-8">
          <h2 className="text-foreground mb-3 text-lg font-semibold">
            {t("testTitle")}
          </h2>
          <ol className="space-y-3">
            {detail.test.map((q, i) => {
              const right = q.answer !== null && q.answer === q.correct;
              return (
                <li key={i} className={card}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-foreground text-sm font-medium text-pretty">
                      {i + 1}. {q.prompt}
                    </p>
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full",
                        right
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
                      )}
                    >
                      {right ? (
                        <Check className="size-4" aria-label={t("right")} />
                      ) : (
                        <X className="size-4" aria-label={t("wrong")} />
                      )}
                    </span>
                  </div>
                  <ul className="mt-2 space-y-1 text-sm">
                    {q.options.map((o, j) => (
                      <li
                        key={j}
                        className={cn(
                          "text-pretty",
                          j === q.correct
                            ? "text-foreground font-medium"
                            : "text-muted-foreground",
                        )}
                      >
                        {o}
                        {j === q.correct ? ` · ${t("correctAnswer")}` : ""}
                        {j === q.answer && j !== q.correct
                          ? ` · ${t("candidateAnswer")}`
                          : ""}
                      </li>
                    ))}
                  </ul>
                  {q.answer === null || q.answer < 0 ? (
                    <p className="text-muted-foreground mt-2 text-xs">
                      {t("noAnswer")}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      {detail.transcript.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-foreground mb-3 text-lg font-semibold">
            {t("transcriptTitle")}
          </h2>
          <div className={cn(card, "space-y-3")}>
            {detail.transcript.map((m, i) => (
              <div key={i}>
                <p className="text-muted-foreground text-xs font-semibold">
                  {m.role === "candidate" ? name : t("agentName")}
                </p>
                <p className="text-foreground text-sm whitespace-pre-wrap text-pretty">
                  {m.text}
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <p className="text-muted-foreground mt-8 text-xs text-pretty">
        {t("disclaimer")}
      </p>
    </Container>
  );
}
