import type { Metadata } from "next";

import { TrendLineChart } from "@/components/admin/charts";
import { DataTable, type Column } from "@/components/admin/data-table";
import {
  Funnel,
  InsightsError,
  InsightsHeader,
  num,
  Panel,
  ShareBars,
} from "@/components/admin/insights";
import { StatCard } from "@/components/ui/stat-card";
import { Link } from "@/i18n/navigation";
import { getTraffic } from "@/lib/admin/data/insights";
import {
  change,
  deviceLabel,
  localeLabel,
  share,
  type TrafficSource,
} from "@/lib/admin/insights";
import { periodOf } from "@/lib/admin/period";
import { pickParam } from "@/lib/admin/search-params";
import { adminStrings } from "@/lib/admin/strings";
import { requireAdmin } from "@/lib/auth/require-admin";
import { formatDate, groupNumber } from "@/lib/format";
import {
  GROUP_LABEL,
  LANDING_LABEL,
  sourceLabel,
  type SourceGroup,
} from "@/lib/visits/source";

export const metadata: Metadata = { title: adminStrings.nav.analytics };
export const dynamic = "force-dynamic";

const PATH = "/admin/analytics/traffic";

export default async function AdminTrafficPage({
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
  const raw = pickParam(sp.source);
  const source = raw && /^[a-z0-9_]{2,40}$/.test(raw) ? raw : null;

  const data = await getTraffic(period, source);
  if (!data) return <InsightsError />;
  const { totals: t } = data;
  const keep = period.query;

  const groups = new Map<string, number>();
  for (const s of data.sources)
    groups.set(s.group, (groups.get(s.group) ?? 0) + s.visits);

  const columns: Column<TrafficSource>[] = [
    {
      key: "source",
      header: "Manba",
      render: (s) => (
        <div>
          <Link
            href={{ pathname: PATH, query: { ...keep, source: s.source } }}
            className="text-foreground font-medium underline decoration-[var(--border)] underline-offset-4 hover:decoration-current"
          >
            {sourceLabel(s.source)}
          </Link>
          <p className="text-muted-foreground text-xs">
            {GROUP_LABEL[s.group as SourceGroup] ?? s.group}
          </p>
        </div>
      ),
    },
    {
      key: "visits",
      header: "Tashrif",
      className: "whitespace-nowrap",
      render: (s) => (
        <>
          {num(s.visits)}
          <p className="text-muted-foreground text-xs">
            {share(s.visits, t.visits)}
            {change(s.visits, s.prev_visits)
              ? ` · ${change(s.visits, s.prev_visits)}`
              : ""}
          </p>
        </>
      ),
    },
    ...(
      [
        ["opened", "Ish ochgan"],
        ["contacted", "Aloqa bosgan"],
        ["applied", "Ariza bergan"],
        ["signed_up", "Roʻyxatdan oʻtgan"],
        ["posted", "Eʼlon bergan"],
      ] as const
    ).map(([key, header]) => ({
      key,
      header,
      render: (s: TrafficSource) => (
        <>
          {num(s[key])}
          <p className="text-muted-foreground text-xs">
            {share(s[key], s.visits)}
          </p>
        </>
      ),
    })),
  ];

  return (
    <div className="space-y-6">
      <InsightsHeader
        tab="traffic"
        title={
          source ? `Manba: ${sourceLabel(source)}` : "Odamlar qayerdan keladi"
        }
        hint={
          source ? (
            <Link
              href={{ pathname: PATH, query: keep }}
              className="underline underline-offset-4"
            >
              Barcha manbalar
            </Link>
          ) : (
            <>
              Faqat sayt tashriflari va faqat tahlilga rozilik berganlar:
              haqiqiy son bundan koʻproq, nisbatlar esa toʻgʻri yoʻnalish
              beradi.{" "}
              {data.since
                ? `Hisob ${formatDate(data.since)} dan yuritiladi.`
                : "Hisob birinchi tashrifdan boshlanadi."}
            </>
          )
        }
        period={period}
        exportAs="traffic"
        pathname={PATH}
        query={source ? { source } : {}}
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        <StatCard
          label="Tashriflar"
          value={t.visits}
          hint={
            change(t.visits, t.prev_visits)
              ? `Oldingi davrga nisbatan ${change(t.visits, t.prev_visits)}`
              : undefined
          }
        />
        <StatCard
          label="Ish eʼlonini ochgan"
          value={t.opened}
          hint={share(t.opened, t.visits)}
        />
        <StatCard
          label="Telefon yoki Telegramni bosgan"
          value={t.contacted}
          hint={share(t.contacted, t.visits)}
        />
        <StatCard
          label="Ariza bergan"
          value={t.applied}
          hint={share(t.applied, t.visits)}
        />
        <StatCard
          label="Bitta sahifadan qaytgan"
          value={t.one_page}
          hint={share(t.one_page, t.visits)}
        />
      </div>

      {!source ? (
        <>
          <Panel
            title="Manbalar"
            hint="Foizlar shu manbadan kelgan tashriflarga nisbatan. Manba nomini bossangiz, faqat u boʻyicha hisobot ochiladi."
          >
            <DataTable
              columns={columns}
              rows={data.sources}
              rowKey={(s) => s.source}
              emptyTitle="Bu davrda tashrif yozilmagan"
            />
          </Panel>
        </>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {period.days > 1 ? (
          <Panel title="Kunlar boʻyicha tashriflar">
            <TrendLineChart data={data.daily} />
          </Panel>
        ) : null}
        <Panel title="Tashrifdan natijagacha">
          <Funnel
            steps={[
              { label: "Saytga kirgan", value: t.visits },
              { label: "Ish eʼlonini ochgan", value: t.opened },
              { label: "Telefon yoki Telegramni bosgan", value: t.contacted },
              { label: "Ariza bergan", value: t.applied },
              { label: "Roʻyxatdan oʻtgan", value: t.signed_up },
              { label: "Rezyume saqlagan", value: t.resume },
              { label: "Vakansiya joylagan", value: t.posted },
            ]}
          />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {!source ? (
          <Panel title="Manba turlari">
            <ShareBars
              items={[...groups]
                .sort((a, b) => b[1] - a[1])
                .map(([g, n]) => ({
                  label: GROUP_LABEL[g as SourceGroup] ?? g,
                  value: n,
                }))}
            />
          </Panel>
        ) : null}
        <Panel title="Birinchi ochilgan sahifa">
          <ShareBars
            items={data.landings.map((l) => ({
              label: LANDING_LABEL[l.label] ?? l.label,
              value: l.n,
            }))}
          />
        </Panel>
        <Panel title="Havola turgan saytlar">
          <ShareBars
            items={data.hosts.map((h) => ({ label: h.label, value: h.n }))}
            whole={t.visits}
          />
        </Panel>
        <Panel
          title="Reklama va kanal belgilari"
          hint="Havolaga qoʻshilgan utm_campaign va utm_medium"
        >
          <ShareBars
            items={data.campaigns.map((c) => ({ label: c.label, value: c.n }))}
            whole={t.visits}
          />
        </Panel>
        <Panel title="Qurilma">
          <ShareBars
            items={data.devices.map((d) => ({
              label: deviceLabel(d.label),
              value: d.n,
            }))}
          />
        </Panel>
        <Panel title="Sayt tili">
          <ShareBars
            items={data.locales.map((l) => ({
              label: localeLabel(l.label),
              value: l.n,
            }))}
          />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Eng koʻp ochilgan ishlar">
          <ShareBars
            whole={t.visits}
            items={data.jobs.map((j) => ({
              label: j.company ? `${j.title} · ${j.company}` : j.title,
              value: j.n,
              href: { pathname: `/admin/analytics/jobs/${j.id}`, query: keep },
            }))}
          />
        </Panel>
        <Panel title="Kunning qaysi soatida" hint="Toshkent vaqti">
          <Hours values={data.hours} />
        </Panel>
      </div>
    </div>
  );
}

function Hours({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <div>
      <ul className="flex h-36 items-end gap-0.5">
        {values.map((n, h) => (
          <li
            key={h}
            title={`${String(h).padStart(2, "0")}:00 — ${groupNumber(n)}`}
            className="flex h-full flex-1 items-end"
          >
            <span className="sr-only">
              {h}:00 — {n}
            </span>
            <span
              aria-hidden
              className="block w-full rounded-t-[3px] bg-[var(--chart-series)]"
              style={{ height: n ? `${Math.max(3, (n / max) * 100)}%` : 0 }}
            />
          </li>
        ))}
      </ul>
      <div
        aria-hidden
        className="text-muted-foreground border-border mt-1 flex justify-between border-t pt-1 font-mono text-[11px]"
      >
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>23</span>
      </div>
    </div>
  );
}
