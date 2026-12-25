import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TrendLineChart } from "@/components/admin/charts";
import {
  Funnel,
  InsightsHeader,
  Panel,
  ShareBars,
} from "@/components/admin/insights";
import { StatCard } from "@/components/ui/stat-card";
import { Link } from "@/i18n/navigation";
import { getJobInsight } from "@/lib/admin/data/insights";
import {
  applicationLabel,
  jobMissingLabel,
  periodOf,
} from "@/lib/admin/insights";
import { pickParam } from "@/lib/admin/search-params";
import { requireAdmin } from "@/lib/auth/require-admin";
import { categoryLabel } from "@/lib/category-label";
import { formatDate } from "@/lib/format";
import { sourceLabel } from "@/lib/visits/source";

export const metadata: Metadata = { title: "Vakansiya statistikasi" };
export const dynamic = "force-dynamic";

export default async function AdminJobInsightPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, id } = await params;
  await requireAdmin(locale);
  const days = periodOf(pickParam((await searchParams).days));
  const job = await getJobInsight(id, days);
  if (!job) notFound();

  const views = job.daily.reduce((sum, p) => sum + p.n, 0);
  const applications = Object.values(job.applications).reduce(
    (sum, n) => sum + n,
    0,
  );
  const facts = [
    job.company,
    job.category ? categoryLabel("uz", { name: job.category }) : null,
    job.city,
    job.source ? `manba: ${job.source}` : "ish beruvchi joylagan",
    job.posted_at ? `joylangan ${formatDate(job.posted_at)}` : null,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <InsightsHeader
        tab="jobs"
        title={job.title}
        hint={
          <>
            {facts.join(" · ")} ·{" "}
            <Link
              href={`/jobs/${job.id}`}
              className="underline underline-offset-4"
            >
              eʼlonni ochish
            </Link>
          </>
        }
        days={days}
        pathname={`/admin/analytics/jobs/${job.id}`}
      />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Koʻrishlar (davr)" value={views} />
        <StatCard label="Koʻrishlar (jami)" value={job.views_total} />
        <StatCard label="Arizalar (jami)" value={applications} />
        <StatCard
          label="Eʼlon toʻliqligi"
          value={Math.round(job.quality)}
          hint="100 dan"
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {days > 1 ? (
          <Panel title="Kunlar boʻyicha koʻrishlar" hint="Sayt va ilova">
            <TrendLineChart data={job.daily} />
          </Panel>
        ) : null}
        <Panel title="Saytda nima qilishgan">
          <Funnel
            steps={[
              { label: "Eʼlonni ochgan", value: job.events.job_open ?? 0 },
              { label: "Telefonni bosgan", value: job.events.phone_click ?? 0 },
              {
                label: "Telegramni bosgan",
                value: job.events.telegram_click ?? 0,
              },
              { label: "Saqlagan", value: job.events.bookmark ?? 0 },
              { label: "Ariza bergan", value: job.events.application ?? 0 },
            ]}
          />
        </Panel>
        <Panel title="Qayerdan kelib ochishgan">
          <ShareBars
            items={job.sources.map((s) => ({
              label: sourceLabel(s.label),
              value: s.n,
              href: {
                pathname: "/admin/analytics",
                query: { source: s.label },
              },
            }))}
          />
        </Panel>
        <Panel title="Arizalar holati">
          <ShareBars
            items={Object.entries(job.applications).map(([k, n]) => ({
              label: applicationLabel(k),
              value: n,
            }))}
          />
        </Panel>
        <Panel title="Eʼlonda nima yetishmaydi">
          {job.missing.length ? (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {job.missing.map((m) => (
                <li key={m}>{jobMissingLabel(m)}</li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              Asosiy maʼlumotlar toʻliq.
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}
