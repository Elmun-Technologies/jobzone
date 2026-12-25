import type { Metadata } from "next";

import { DataTable, type Column } from "@/components/admin/data-table";
import {
  InsightsError,
  InsightsHeader,
  num,
  Panel,
  ShareBars,
} from "@/components/admin/insights";
import { StatCard } from "@/components/ui/stat-card";
import { Link } from "@/i18n/navigation";
import { getMarket } from "@/lib/admin/data/insights";
import {
  dec,
  MARKET_MIN,
  marketVerdict,
  share,
  tradeName,
  verdictLabel,
  type Market,
  type MarketRow,
  type MarketVerdict,
} from "@/lib/admin/insights";
import { periodOf } from "@/lib/admin/period";
import { pickParam } from "@/lib/admin/search-params";
import { requireAdmin } from "@/lib/auth/require-admin";
import { groupNumber } from "@/lib/format";

export const metadata: Metadata = { title: "Bozor xaritasi" };
export const dynamic = "force-dynamic";

const PATH = "/admin/analytics/market";
const LINK =
  "text-foreground font-medium underline decoration-[var(--border)] underline-offset-4 hover:decoration-current";

const mln = (n: number) => `${dec(n / 1_000_000)} mln`;

export default async function AdminMarketPage({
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
  const region = pickParam(sp.region)?.slice(0, 60) || null;
  const trade = pickParam(sp.trade)?.slice(0, 80) || null;
  const data = await getMarket(period, region, trade);
  if (!data) return <InsightsError />;

  const filter: Record<string, string> = {
    ...(region ? { region } : {}),
    ...(trade ? { trade } : {}),
  };
  const to = (q: { region?: string | null; trade?: string | null }) => {
    const next = { region, trade, ...q };
    return {
      pathname: PATH,
      query: {
        ...period.query,
        ...(next.region ? { region: next.region } : {}),
        ...(next.trade ? { trade: next.trade } : {}),
      },
    };
  };
  const by = (v: MarketVerdict) =>
    data.rows
      .filter((r) => !r.trade.startsWith("~") && marketVerdict(r, data) === v)
      .slice(0, 8);

  const columns: Column<MarketRow>[] = [
    {
      key: "trade",
      header: "Kasb",
      className: "min-w-48",
      render: (r) => (
        <div>
          <Link href={to({ trade: r.trade })} className={LINK}>
            {tradeName(r.trade)}
          </Link>
          <p className="text-muted-foreground text-xs">
            {trade ? null : verdictLabel[marketVerdict(r, data)]}
          </p>
        </div>
      ),
    },
    {
      key: "open",
      header: "Ochiq vakansiya",
      render: (r) => (
        <>
          {num(r.open)}
          <p className="text-muted-foreground text-xs whitespace-nowrap">
            yangi +{groupNumber(r.fresh)}
          </p>
        </>
      ),
    },
    { key: "companies", header: "Kompaniya", render: (r) => num(r.companies) },
    { key: "seekers", header: "Ish izlovchi", render: (r) => num(r.seekers) },
    {
      key: "interest",
      header: "Bitta eʼlonga koʻrish",
      render: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {r.open ? dec(r.views / r.open) : "—"}
        </span>
      ),
    },
    {
      key: "act",
      header: "Aloqa va ariza",
      render: (r) => num(r.contacts + r.applications),
    },
    {
      key: "pay",
      header: "Oʻrtacha maosh",
      className: "whitespace-nowrap",
      render: (r) =>
        r.pay ? (
          <>
            <span className="font-mono text-xs tabular-nums">{mln(r.pay)}</span>
            {r.pay_low && r.pay_high && r.paid >= MARKET_MIN ? (
              <p className="text-muted-foreground text-xs">
                {mln(r.pay_low)} – {mln(r.pay_high)}
              </p>
            ) : null}
          </>
        ) : (
          "—"
        ),
    },
    {
      key: "want",
      header: "Izlovchi soʻraydi",
      className: "whitespace-nowrap",
      render: (r) =>
        r.want ? (
          <span className="font-mono text-xs tabular-nums">{mln(r.want)}</span>
        ) : (
          "—"
        ),
    },
  ];
  const regions: Column<Market["regions"][number]>[] = [
    {
      key: "region",
      header: "Hudud",
      render: (r) =>
        r.region ? (
          <Link href={to({ region: r.region })} className={LINK}>
            {r.region}
          </Link>
        ) : (
          "Koʻrsatilmagan"
        ),
    },
    { key: "open", header: "Ochiq", render: (r) => num(r.open) },
    { key: "seekers", header: "Ish izlovchi", render: (r) => num(r.seekers) },
    {
      key: "pay",
      header: "Oʻrtacha maosh",
      render: (r) => (r.pay ? mln(r.pay) : "—"),
    },
  ];

  return (
    <div className="space-y-6">
      <InsightsHeader
        tab="market"
        title={
          trade || region
            ? [trade ? tradeName(trade) : "Barcha kasblar", region]
                .filter(Boolean)
                .join(", ")
            : "Bozor xaritasi: qaysi kasb kerak"
        }
        hint={
          trade || region ? (
            <Link
              href={{ pathname: PATH, query: period.query }}
              className="underline underline-offset-4"
            >
              Butun bozor
            </Link>
          ) : (
            "Vakansiya va odamlar soni bugungi holat, koʻrish va arizalar tanlangan davr uchun. Maosh faqat oylik koʻrsatilgan eʼlonlardan."
          )
        }
        period={period}
        pathname={PATH}
        query={filter}
        exportAs="market"
      />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Ochiq vakansiyalar" value={data.open} />
        <StatCard label="Shu ishni izlayotganlar" value={data.seekers} />
        <StatCard label="Koʻrishlar" value={data.views} />
        <StatCard
          label="Kasbi aniqlanmagan eʼlonlar"
          value={data.unsorted}
          hint={share(data.unsorted, data.open)}
        />
      </div>

      {!trade ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {(
            [
              [
                "short",
                "Kadr yetishmaydi",
                "Eʼlon koʻp, qiziqqan odam kam: bitta eʼlonga koʻrish oʻrtachadan ancha past.",
              ],
              [
                "crowded",
                "Ish yetishmaydi",
                "Odam koʻp, eʼlon kam: bitta eʼlonga koʻrish oʻrtachadan ancha yuqori yoki eʼlonning oʻzi yoʻq. Shu ishlarga ish beruvchi jalb qilish kerak.",
              ],
            ] as const
          ).map(([v, title, hint]) => (
            <Panel key={v} title={title} hint={hint}>
              <ShareBars
                items={by(v).map((r) => ({
                  label: tradeName(r.trade),
                  value: r.open,
                  note: r.open
                    ? `${dec(r.views / r.open)} koʻrish`
                    : `eʼlon yoʻq, ${groupNumber(r.seekers)} odam izlaydi`,
                  href: to({ trade: r.trade }),
                }))}
              />
            </Panel>
          ))}
        </div>
      ) : null}

      <Panel
        title={trade ? "Shu kasb" : `Barcha kasblar (${data.rows.length})`}
        hint={`Kasb eʼlon nomidan aniqlanadi (oʻzbekcha, ruscha, inglizcha). ${MARKET_MIN} tadan kam vakansiyasi bor kasbga xulosa berilmaydi.`}
      >
        <DataTable columns={columns} rows={data.rows} rowKey={(r) => r.trade} />
      </Panel>

      {!trade && !region && data.cells.length ? (
        <Panel
          title="Kasb va hudud"
          hint="Eng koʻp soʻralgan 15 kasb: ochiq vakansiyalar soni. Boʻsh katak: eʼlon yoʻq."
        >
          <Grid cells={data.cells} to={to} />
        </Panel>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        {!region ? (
          <Panel title="Hududlar">
            <DataTable
              columns={regions}
              rows={data.regions}
              rowKey={(r) => r.region || "none"}
            />
          </Panel>
        ) : null}
        {trade ? (
          <Panel title="Kimlar eng koʻp izlaydi">
            <ShareBars
              whole={data.open}
              items={data.companies.map((c) => ({
                label: c.label,
                value: c.n,
              }))}
            />
          </Panel>
        ) : null}
        {data.untitled.length ? (
          <Panel
            title="Kasbi aniqlanmagan nomlar"
            hint="Sonlarga qoʻshilgan, «Boshqa» qatorlarida turibdi."
          >
            <ShareBars
              whole={data.unsorted}
              items={data.untitled.map((u) => ({ label: u.label, value: u.n }))}
            />
          </Panel>
        ) : null}
      </div>
    </div>
  );
}

function Grid({
  cells,
  to,
}: {
  cells: Market["cells"];
  to: (q: { region: string; trade: string }) => {
    pathname: string;
    query: Record<string, string>;
  };
}) {
  const sum = (key: "t" | "r") => {
    const m = new Map<string, number>();
    for (const c of cells) m.set(c[key], (m.get(c[key]) ?? 0) + c.n);
    return [...m].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  };
  const trades = sum("t");
  const regions = sum("r");
  const at = new Map(cells.map((c) => [`${c.t}|${c.r}`, c.n]));
  const max = Math.max(1, ...cells.map((c) => c.n));
  return (
    <div className="overflow-x-auto">
      <table className="text-xs">
        <thead>
          <tr>
            <th className="bg-card sticky left-0" />
            {regions.map((r) => (
              <th
                key={r}
                scope="col"
                className="text-muted-foreground max-w-20 min-w-16 p-1.5 text-center align-bottom font-medium"
              >
                {r}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {trades.map((t) => (
            <tr key={t}>
              <th
                scope="row"
                className="bg-card text-foreground sticky left-0 max-w-40 min-w-32 py-1 pr-3 text-left font-medium"
              >
                {t}
              </th>
              {regions.map((r) => {
                const n = at.get(`${t}|${r}`) ?? 0;
                return (
                  <td key={r} className="p-0.5">
                    {n ? (
                      <Link
                        href={to({ trade: t, region: r })}
                        className="border-border text-foreground hover:border-foreground relative block rounded-md border py-1.5 text-center font-mono tabular-nums"
                      >
                        <span
                          aria-hidden
                          className="absolute inset-0 rounded-md bg-[var(--chart-series)]"
                          style={{ opacity: 0.04 + (n / max) * 0.26 }}
                        />
                        <span className="relative">{groupNumber(n)}</span>
                      </Link>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
