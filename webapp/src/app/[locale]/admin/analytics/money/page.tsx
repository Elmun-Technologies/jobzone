import type { Metadata } from "next";

import { TrendBarChart } from "@/components/admin/charts";
import { DataTable, type Column } from "@/components/admin/data-table";
import {
  against,
  InsightsError,
  InsightsHeader,
  num,
  Panel,
  ShareBars,
  Sum,
} from "@/components/admin/insights";
import { Pagination } from "@/components/admin/pagination";
import { StatCard } from "@/components/ui/stat-card";
import { Link } from "@/i18n/navigation";
import { getMoney, INSIGHT_PAGE } from "@/lib/admin/data/insights";
import { stamp } from "@/lib/admin/export";
import {
  itemLabel,
  providerLabel,
  serviceLabel,
  type Money,
  type MoneyRow,
} from "@/lib/admin/insights";
import { periodOf } from "@/lib/admin/period";
import { pickParam } from "@/lib/admin/search-params";
import { requireAdmin } from "@/lib/auth/require-admin";
import { formatDate, groupNumber } from "@/lib/format";
import { sourceLabel } from "@/lib/visits/source";

export const metadata: Metadata = { title: "Pul" };
export const dynamic = "force-dynamic";

const PATH = "/admin/analytics/money";
const from = (source: string) =>
  source ? sourceLabel(source) : "Manbasi nomaʼlum";

function Payer({ id, name }: { id: string | null; name: string | null }) {
  const label = name || "Ismsiz";
  return id ? (
    <Link
      href={`/admin/analytics/people/${id}`}
      className="text-foreground font-medium underline decoration-[var(--border)] underline-offset-4 hover:decoration-current"
    >
      {label}
    </Link>
  ) : (
    <span className="text-foreground font-medium">{label}</span>
  );
}

export default async function AdminMoneyPage({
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
  const data = await getMoney(period, page);
  if (!data) return <InsightsError />;
  const { totals: t } = data;

  const services: Column<Money["services"][number]>[] = [
    {
      key: "service",
      header: "Xizmat",
      className: "min-w-40",
      render: (s) => serviceLabel(s.service),
    },
    { key: "n", header: "Soni", render: (s) => num(s.n) },
    { key: "cash", header: "Yangi pul, soʻm", render: (s) => num(s.cash) },
    { key: "used", header: "Hamyondan, soʻm", render: (s) => num(s.used) },
  ];
  const payers: Column<Money["payers"][number]>[] = [
    {
      key: "who",
      header: "Kim",
      className: "min-w-40",
      render: (p) => (
        <>
          <Payer id={p.id} name={p.name} />
          <p className="text-muted-foreground text-xs">{from(p.source)}</p>
        </>
      ),
    },
    { key: "sum", header: "Toʻlagan", render: (p) => <Sum n={p.amount} /> },
    { key: "n", header: "Marta", render: (p) => num(p.n) },
    {
      key: "last",
      header: "Oxirgisi",
      className: "whitespace-nowrap",
      render: (p) => formatDate(p.last_at),
    },
  ];
  const rows: Column<MoneyRow>[] = [
    {
      key: "at",
      header: "Sana",
      className: "whitespace-nowrap font-mono text-xs tabular-nums",
      render: (r) => stamp(r.at),
    },
    {
      key: "who",
      header: "Kim",
      className: "min-w-40",
      render: (r) => (
        <>
          <Payer id={r.payer} name={r.name} />
          <p className="text-muted-foreground text-xs">{from(r.source)}</p>
        </>
      ),
    },
    {
      key: "what",
      header: "Nima uchun",
      className: "min-w-40",
      render: (r) => (
        <>
          {serviceLabel(r.service)}
          {itemLabel(r) ? (
            <p className="text-muted-foreground text-xs">{itemLabel(r)}</p>
          ) : null}
        </>
      ),
    },
    {
      key: "how",
      header: "Toʻlov usuli",
      render: (r) => providerLabel(r.provider),
    },
    {
      key: "amount",
      header: "Summa",
      render: (r) => (
        <>
          <Sum n={r.amount} />
          {r.amount < 0 ? (
            <p className="text-muted-foreground text-xs">qaytarilgan</p>
          ) : null}
        </>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <InsightsHeader
        tab="money"
        title="Qancha pul tushdi va qayerdan"
        hint="Har bir toʻlov bir marta sanaladi. Hamyonni toʻldirish yangi pul; hamyondan sotib olingan xizmat yangi pul emas, u alohida koʻrsatiladi."
        period={period}
        pathname={PATH}
        exportAs="money"
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1.7fr_1fr_1fr_1.5fr]">
        <StatCard
          label="Tushgan pul, soʻm"
          value={t.cash}
          hint={against(t.cash, t.prev)}
        />
        <StatCard
          label="Toʻlovlar"
          value={t.payments}
          hint={
            t.payments
              ? `oʻrtacha ${groupNumber(Math.round((t.cash + t.refunds) / t.payments))} soʻm`
              : undefined
          }
        />
        <StatCard label="Toʻlagan mijozlar" value={t.payers} />
        <StatCard label="Qaytarilgan, soʻm" value={t.refunds} />
      </div>
      {period.days > 1 ? (
        <Panel title="Kunlar boʻyicha tushum">
          <TrendBarChart data={data.daily} unit="soʻm" />
        </Panel>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          title="Nimaga toʻlashmoqda"
          hint="«Yangi pul»: Payme, Click, karta yoki qoʻlda. «Hamyondan»: oldin toʻldirilgan puldan sotib olingan."
        >
          <DataTable
            columns={services}
            rows={data.services}
            rowKey={(s) => s.service}
            emptyTitle="Bu davrda toʻlov yoʻq"
          />
        </Panel>
        <Panel
          title="Qaysi manbadan kelgan mijozlar toʻlaydi"
          hint="Mijoz roʻyxatdan oʻtganda qaysi manbadan kelgani. Tahlilga rozi boʻlmaganlar va ilovadan kirganlarda maʼlum emas."
        >
          <ShareBars
            items={data.sources
              .filter((s) => s.amount > 0)
              .map((s) => ({
                label: `${from(s.source)} · ${groupNumber(s.payers)} mijoz`,
                value: s.amount,
              }))}
          />
        </Panel>
        <Panel title="Toʻlov usuli">
          <ShareBars
            items={data.providers
              .filter((p) => p.n > 0)
              .map((p) => ({ label: providerLabel(p.label), value: p.n }))}
          />
        </Panel>
        <Panel title="Hamyonlar">
          <dl className="space-y-3 text-sm">
            {(
              [
                ["Shu davrda hamyondan ishlatilgan", t.used],
                ["Shu davrda berilgan bonus", t.bonus],
                ["Hozir mijozlar hamyonida turgan qoldiq", t.balance],
              ] as const
            ).map(([label, n]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd>
                  <Sum n={n} />
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
      <Panel title="Eng koʻp toʻlagan mijozlar">
        <DataTable
          columns={payers}
          rows={data.payers}
          rowKey={(p) => p.id ?? p.name ?? p.last_at}
          emptyTitle="Bu davrda toʻlov yoʻq"
        />
      </Panel>
      <Panel title={`Barcha yozuvlar (${groupNumber(data.total)})`}>
        <DataTable
          columns={rows}
          rows={data.rows}
          rowKey={(r) => `${r.ref}-${r.amount}`}
          emptyTitle="Bu davrda toʻlov yoʻq"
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
