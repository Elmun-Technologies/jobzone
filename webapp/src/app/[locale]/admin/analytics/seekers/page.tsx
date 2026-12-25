import type { Metadata } from "next";

import { DataTable, type Column } from "@/components/admin/data-table";
import {
  Funnel,
  InsightsError,
  InsightsHeader,
  num,
  Panel,
  ShareBars,
} from "@/components/admin/insights";
import { Pagination } from "@/components/admin/pagination";
import { Link } from "@/i18n/navigation";
import { getSeekers, INSIGHT_PAGE } from "@/lib/admin/data/insights";
import { signInLabel, type Seekers } from "@/lib/admin/insights";
import { periodOf } from "@/lib/admin/period";
import { pickParam } from "@/lib/admin/search-params";
import { requireAdmin } from "@/lib/auth/require-admin";
import { formatDate, groupNumber } from "@/lib/format";

export const metadata: Metadata = { title: "Ish izlovchilar statistikasi" };
export const dynamic = "force-dynamic";

const PATH = "/admin/analytics/seekers";

export default async function AdminSeekersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  await requireAdmin(locale);
  const sp = await searchParams;
  const period = periodOf(sp);
  const page = Math.max(1, Number(pickParam(sp.page)) || 1);
  const data = await getSeekers(period, page);
  if (!data) return <InsightsError />;
  const f = data.funnel;

  const columns: Column<Seekers["rows"][number]>[] = [
    {
      key: "who",
      header: "Kim",
      className: "min-w-48",
      render: (p) => (
        <div>
          <Link
            href={`/admin/analytics/people/${p.id}`}
            className="text-foreground font-medium underline decoration-[var(--border)] underline-offset-4 hover:decoration-current"
          >
            {p.name || "Ismsiz"}
          </Link>
          <p className="text-muted-foreground text-xs">
            {[p.position, p.city].filter(Boolean).join(" · ") || "—"}
          </p>
        </div>
      ),
    },
    {
      key: "resume",
      header: "Rezyume",
      render: (p) => (
        <span className="font-mono text-xs tabular-nums">{p.points}/6</span>
      ),
    },
    { key: "apps", header: "Ariza", render: (p) => num(p.applications) },
    {
      key: "joined",
      header: "Kelgan",
      className: "whitespace-nowrap",
      render: (p) => formatDate(p.created_at),
    },
    {
      key: "active",
      header: "Oxirgi faollik",
      className: "whitespace-nowrap",
      render: (p) => formatDate(p.active_at),
    },
  ];

  return (
    <div className="space-y-6">
      <InsightsHeader
        tab="seekers"
        title="Ish izlovchilar"
        hint="Shu davrda roʻyxatdan oʻtganlar va ular qayergacha yetib borgani."
        period={period}
        exportAs="seekers"
        pathname={PATH}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Roʻyxatdan ishga kirishgacha">
          <Funnel
            steps={[
              { label: "Roʻyxatdan oʻtgan", value: f.registered },
              { label: "Rezyumesi tayyor (6 dan 4+)", value: f.resume },
              { label: "Ariza bergan", value: f.applied },
              { label: "Javob olgan", value: f.answered },
              { label: "Suhbatga chaqirilgan", value: f.interview },
              { label: "Ishga olingan", value: f.hired },
            ]}
          />
        </Panel>
        <Panel
          title="Rezyume toʻliqligi"
          hint="Ism, lavozim, telefon, oʻzi haqida, tajriba, koʻnikma: har biri bir ball"
        >
          <ShareBars
            items={data.points
              .map((n, i) => ({ label: `6 dan ${i}`, value: n }))
              .reverse()}
          />
        </Panel>
        <Panel
          title="Qanday ish qidirishmoqda"
          hint="Yonida: nomida shu soʻz bor ochiq vakansiyalar. 0 boʻlsa, talab bor, taklif yoʻq."
        >
          <ShareBars
            items={data.positions.map((p) => ({
              label: p.label,
              value: p.n,
              note: `${groupNumber(p.open)} ta eʼlon`,
            }))}
          />
        </Panel>
        <Panel title="Hududlar">
          <ShareBars
            items={data.regions.map((r) => ({ label: r.label, value: r.n }))}
          />
        </Panel>
        <Panel title="Qanday kirishgan">
          <ShareBars
            items={data.sign_in.map((s) => ({
              label: signInLabel(s.label),
              value: s.n,
            }))}
          />
        </Panel>
      </div>
      <Panel
        title={`Roʻyxat (${groupNumber(data.total)})`}
        hint="Ismni bossangiz, shu odamning barcha qadamlari ochiladi. Har bir ochish jurnalga yoziladi."
      >
        <DataTable
          columns={columns}
          rows={data.rows}
          rowKey={(p) => p.id}
          emptyTitle="Bu davrda yangi ish izlovchi yoʻq"
        />
        <Pagination
          pathname={PATH}
          page={page}
          hasNext={page * INSIGHT_PAGE < data.total}
          query={period.query}
        />
      </Panel>
    </div>
  );
}
