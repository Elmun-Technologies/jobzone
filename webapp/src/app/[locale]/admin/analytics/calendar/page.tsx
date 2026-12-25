import type { Metadata } from "next";

import { InsightsError, InsightsHeader } from "@/components/admin/insights";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getCalendar } from "@/lib/admin/data/insights";
import {
  DAY_METRICS,
  dayMetricLabel,
  shortNumber,
  type DayMetric,
} from "@/lib/admin/insights";
import {
  monthOf,
  periodText,
  readDay,
  tashkentToday,
} from "@/lib/admin/period";
import { pickParam } from "@/lib/admin/search-params";
import { requireAdmin } from "@/lib/auth/require-admin";
import { groupNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Kalendar" };
export const dynamic = "force-dynamic";

const PATH = "/admin/analytics/calendar";
const WEEK = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];

export default async function AdminCalendarPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  await requireAdmin(locale);
  const sp = await searchParams;
  const m = monthOf(pickParam(sp.month));
  const metric: DayMetric =
    DAY_METRICS.find((k) => k === pickParam(sp.metric)) ?? "visits";
  const days = await getCalendar(m.first);
  if (!days) return <InsightsError />;

  const asked = readDay(pickParam(sp.day));
  const chosen =
    days.find((d) => d.d === asked) ??
    days.find((d) => d.d === tashkentToday()) ??
    days.at(-1);
  const max = Math.max(1, ...days.map((d) => d[metric]));
  const total = (k: DayMetric) => days.reduce((sum, d) => sum + d[k], 0);
  const unit = (k: DayMetric) => (k === "cash" ? " soʻm" : "");
  const link = (q: Record<string, string>) => ({
    pathname: PATH,
    query: { month: m.month, metric, ...q },
  });
  const wholeMonth = days.length
    ? { from: m.first, to: days[days.length - 1].d }
    : null;

  return (
    <div className="space-y-6">
      <InsightsHeader
        tab="calendar"
        title={m.title}
        hint="Koʻrsatkichni tanlang, keyin kunni bosing: oʻsha kunning toʻliq hisoboti ochiladi. Toshkent vaqti."
        pathname={PATH}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={{ pathname: PATH, query: { month: m.prev, metric } }}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          Oldingi oy
        </Link>
        {m.next ? (
          <Link
            href={{ pathname: PATH, query: { month: m.next, metric } }}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            Keyingi oy
          </Link>
        ) : null}
      </div>

      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {DAY_METRICS.map((k) => (
          <li key={k}>
            <Link
              href={link({ metric: k, ...(asked ? { day: asked } : {}) })}
              aria-current={k === metric ? "true" : undefined}
              className={cn(
                "bg-card block h-full rounded-xl border p-3.5 transition-colors",
                k === metric
                  ? "border-foreground ring-foreground ring-1"
                  : "border-border hover:border-foreground/25",
              )}
            >
              <span className="text-foreground block text-lg font-light tabular-nums sm:text-xl">
                {groupNumber(total(k))}
                {unit(k)}
              </span>
              <span className="text-muted-foreground block text-xs">
                {dayMetricLabel[k]}, oy boʻyicha
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <section aria-label={`${m.title}: ${dayMetricLabel[metric]}`}>
        <div
          aria-hidden
          className="text-muted-foreground mb-1.5 grid grid-cols-7 gap-1 text-center text-xs sm:gap-1.5"
        >
          {WEEK.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <ol className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {Array.from({ length: m.days }, (_, i) => {
            const date = `${m.month}-${String(i + 1).padStart(2, "0")}`;
            const day = days[i];
            const n = day?.[metric] ?? 0;
            const on = day !== undefined && day.d === chosen?.d;
            return (
              <li
                key={date}
                style={i === 0 ? { gridColumnStart: m.lead + 1 } : undefined}
              >
                {day ? (
                  <Link
                    href={link({ day: date })}
                    scroll={false}
                    aria-current={on ? "date" : undefined}
                    aria-label={`${periodText({ from: date, to: date })}: ${groupNumber(n)}${unit(metric)}`}
                    className={cn(
                      "relative flex h-16 flex-col justify-between overflow-hidden rounded-lg border p-1.5 transition-colors sm:h-20 sm:p-2.5",
                      on
                        ? "border-foreground ring-foreground ring-1"
                        : "border-border hover:border-foreground/40",
                    )}
                  >
                    <span
                      aria-hidden
                      className="absolute inset-0 bg-[var(--chart-series)]"
                      style={{ opacity: n > 0 ? 0.05 + (n / max) * 0.25 : 0 }}
                    />
                    <span className="text-muted-foreground relative text-xs tabular-nums">
                      {i + 1}
                    </span>
                    <span className="text-foreground relative text-[11px] leading-tight font-medium tabular-nums sm:text-sm">
                      {n === 0 ? "–" : shortNumber(n)}
                    </span>
                  </Link>
                ) : (
                  <span className="border-border text-muted-foreground/60 block h-16 rounded-lg border border-dashed p-1.5 text-xs tabular-nums sm:h-20 sm:p-2.5">
                    {i + 1}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      {chosen ? (
        <section className="border-border bg-card rounded-xl border p-5">
          <h2 className="text-foreground text-sm font-semibold">
            {periodText({ from: chosen.d, to: chosen.d })}
          </h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {DAY_METRICS.map((k) => (
              <div key={k}>
                <dt className="text-muted-foreground text-xs">
                  {dayMetricLabel[k]}
                </dt>
                <dd className="text-foreground text-xl font-light tabular-nums">
                  {groupNumber(chosen[k])}
                  {unit(k)}
                </dd>
              </div>
            ))}
          </dl>
          <Reports title="Shu kun" from={chosen.d} to={chosen.d} />
          {wholeMonth ? <Reports title="Butun oy" {...wholeMonth} /> : null}
        </section>
      ) : null}
    </div>
  );
}

function Reports({
  title,
  from,
  to,
}: {
  title: string;
  from: string;
  to: string;
}) {
  return (
    <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
      <span className="text-muted-foreground">{title}:</span>
      {(
        [
          ["pul", "/money"],
          ["manbalar", "/traffic"],
          ["ishlar", "/jobs"],
          ["ish izlovchilar", "/seekers"],
          ["ish beruvchilar", "/employers"],
          ["bozor", "/market"],
          ["umumiy", ""],
        ] as const
      ).map(([label, path]) => (
        <Link
          key={label}
          href={{ pathname: `/admin/analytics${path}`, query: { from, to } }}
          className="text-foreground underline underline-offset-4"
        >
          {label}
        </Link>
      ))}
    </p>
  );
}
