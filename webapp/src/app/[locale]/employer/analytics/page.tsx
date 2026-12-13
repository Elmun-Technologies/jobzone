import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/states";
import { requireEmployer } from "@/lib/auth/require-employer";
import { getMyCompany } from "@/lib/data/employer";
import { getEmployerAnalytics } from "@/lib/data/employer-plan";
import { analyticsTotals } from "@/lib/employer-analytics";
import { groupNumber } from "@/lib/format";
import { EMPLOYER_PLANS_HREF } from "@/lib/plan-limit";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

// Auth-gated, per-employer page; see employer/jobs for why.
export const dynamic = "force-dynamic";

const PERIODS = [7, 30, 90] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "employer" });
  return { title: t("analytics"), robots: { index: false } };
}

export default async function EmployerAnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ days?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireEmployer(locale);
  const company = await getMyCompany();
  if (!company) redirect(`/${locale}/employer/onboarding`);

  const asked = Number((await searchParams).days);
  const days = PERIODS.includes(asked as (typeof PERIODS)[number]) ? asked : 30;
  const t = await getTranslations("employer");
  const data = await getEmployerAnalytics(days);

  return (
    <Container className="max-w-4xl py-10">
      <h1 className="text-foreground flex items-center gap-2 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        <BarChart3 className="text-primary-ink size-6" />
        {t("analytics")}
      </h1>

      {data === null ? (
        <div className="mt-8">
          <EmptyState
            icon={<BarChart3 />}
            title={t("analyticsLockedTitle")}
            description={t("analyticsLockedBody")}
            action={
              <Link
                href={EMPLOYER_PLANS_HREF}
                className="text-primary-ink text-sm font-medium hover:underline"
              >
                {t("planCta")} →
              </Link>
            }
          />
        </div>
      ) : (
        <AnalyticsBody data={data} days={days} t={t} />
      )}
    </Container>
  );
}

function AnalyticsBody({
  data,
  days,
  t,
}: {
  data: NonNullable<Awaited<ReturnType<typeof getEmployerAnalytics>>>;
  days: number;
  t: Awaited<ReturnType<typeof getTranslations<"employer">>>;
}) {
  const totals = analyticsTotals(data);
  const peak = Math.max(1, ...data.daily.map((d) => d.views + d.applications));
  const tiles = [
    ["analyticsViews", totals.views],
    ["analyticsApplications", totals.applications],
    ["analyticsInterviews", totals.interviews],
    ["analyticsHired", totals.hired],
  ] as const;

  return (
    <>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <p className="text-muted-foreground mr-auto text-sm">
          {t("analyticsSubtitle", { days })}
        </p>
        {PERIODS.map((p) => (
          <Link
            key={p}
            href={`/employer/analytics?days=${p}`}
            aria-current={p === days ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-sm font-medium",
              p === days
                ? "border-primary bg-accent text-accent-foreground"
                : "border-border bg-card text-foreground hover:border-primary",
            )}
          >
            {t("analyticsPeriod", { days: p })}
          </Link>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map(([key, value]) => (
          <div
            key={key}
            className="border-border bg-card rounded-xl border p-4"
          >
            <p className="text-muted-foreground text-sm">{t(key)}</p>
            <p className="text-foreground mt-1 text-2xl font-semibold tabular-nums">
              {groupNumber(value)}
            </p>
          </div>
        ))}
      </div>
      {totals.conversion !== null ? (
        <p className="text-muted-foreground mt-2 text-sm">
          {t("analyticsConversion", { value: totals.conversion })}
        </p>
      ) : null}

      <h2 className="text-foreground mt-8 text-lg font-semibold">
        {t("analyticsDaily")}
      </h2>
      <div
        className="border-border bg-card mt-3 flex h-40 items-end gap-px overflow-hidden rounded-xl border p-3"
        role="img"
        aria-label={t("analyticsDaily")}
      >
        {data.daily.map((d) => (
          <div
            key={d.day}
            className="flex h-full min-w-0 flex-1 flex-col justify-end"
            title={`${d.day}: ${t("analyticsViews")} ${d.views}, ${t("analyticsApplications")} ${d.applications}`}
          >
            <div
              className="bg-primary/70 rounded-t-sm"
              style={{ height: `${(d.applications / peak) * 100}%` }}
            />
            <div
              className="bg-foreground/20"
              style={{ height: `${(d.views / peak) * 100}%` }}
            />
          </div>
        ))}
      </div>
      <p className="text-muted-foreground mt-2 flex flex-wrap gap-4 text-xs">
        <span className="flex items-center gap-1.5">
          <span className="bg-foreground/20 size-2.5 rounded-sm" />
          {t("analyticsViews")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="bg-primary/70 size-2.5 rounded-sm" />
          {t("analyticsApplications")}
        </span>
        <span>{t("analyticsViewsNote")}</span>
      </p>

      <h2 className="text-foreground mt-8 text-lg font-semibold">
        {t("analyticsByJob")}
      </h2>
      {data.jobs.length === 0 ? (
        <p className="text-muted-foreground mt-3 text-sm">
          {t("analyticsEmpty")}
        </p>
      ) : (
        <div className="border-border mt-3 overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-muted text-muted-foreground text-left">
              <tr>
                <th className="px-4 py-2 font-medium">{t("myJobs")}</th>
                <th className="px-3 py-2 text-right font-medium">
                  {t("analyticsViews")}
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  {t("analyticsApplications")}
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  {t("analyticsInterviews")}
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  {t("analyticsHired")}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.jobs.map((j) => (
                <tr key={j.jobId} className="border-border border-t">
                  <td className="max-w-[16rem] px-4 py-2">
                    <Link
                      href={`/employer/jobs/${j.jobId}/applicants`}
                      className="text-foreground hover:text-primary-ink block truncate font-medium"
                    >
                      {j.title}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {groupNumber(j.views)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {groupNumber(j.applications)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {groupNumber(j.interviews)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {groupNumber(j.hired)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
