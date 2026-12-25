import { buttonVariants } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/states";
import { Link } from "@/i18n/navigation";
import type { ExportReport } from "@/lib/admin/export";
import { change, share } from "@/lib/admin/insights";
import {
  type Period,
  presetLabel,
  PRESETS,
  tashkentToday,
} from "@/lib/admin/period";
import { adminStrings } from "@/lib/admin/strings";
import { groupNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

const ROOT = "/admin/analytics";
const TABS = [
  { key: "overview", label: "Umumiy", href: ROOT },
  { key: "calendar", label: "Kalendar", href: `${ROOT}/calendar` },
  { key: "money", label: "Pul", href: `${ROOT}/money` },
  { key: "market", label: "Bozor", href: `${ROOT}/market` },
  { key: "traffic", label: "Trafik", href: `${ROOT}/traffic` },
  { key: "jobs", label: "Ishlar", href: `${ROOT}/jobs` },
  { key: "seekers", label: "Ish izlovchilar", href: `${ROOT}/seekers` },
  { key: "employers", label: "Ish beruvchilar", href: `${ROOT}/employers` },
] as const;
export type InsightTab = (typeof TABS)[number]["key"];

/** Heading and section tabs of every statistics page, then its dates: presets
 * or any two days from the calendar. The date form is a plain GET, so it works
 * before the page's script does. */
export function InsightsHeader({
  tab,
  title,
  hint,
  period,
  pathname,
  query = {},
  exportAs,
}: {
  tab: InsightTab;
  title: string;
  hint?: React.ReactNode;
  /** Left out by the calendar, which moves by month. */
  period?: Period;
  /** The page itself, for the period links. */
  pathname: string;
  query?: Record<string, string>;
  /** The report this page hands out as a file. */
  exportAs?: ExportReport;
}) {
  return (
    <header className="space-y-4">
      <nav aria-label="Statistika boʻlimlari" className="-mx-1 overflow-x-auto">
        <ul className="flex w-max gap-1 px-1">
          {TABS.map((t) => (
            <li key={t.key}>
              <Link
                href={{ pathname: t.href, query: period?.query ?? {} }}
                aria-current={t.key === tab ? "page" : undefined}
                className={cn(
                  buttonVariants({
                    variant: t.key === tab ? "primary" : "ghost",
                    size: "sm",
                  }),
                )}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0">
        <h1 className="text-foreground text-[clamp(1.5rem,3vw,2.25rem)] leading-[1.1] font-light tracking-[-0.04em] text-balance">
          {title}
        </h1>
        {hint ? (
          <p className="text-muted-foreground mt-1 max-w-2xl text-sm">{hint}</p>
        ) : null}
      </div>
      {period ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Davr"
          >
            {PRESETS.map((p) => (
              <Link
                key={p}
                href={{
                  pathname,
                  query: { ...query, ...(p === "month" ? {} : { p }) },
                }}
                aria-current={p === period.preset ? "true" : undefined}
                className={cn(
                  buttonVariants({
                    variant: p === period.preset ? "primary" : "outline",
                    size: "sm",
                  }),
                )}
              >
                {presetLabel[p]}
              </Link>
            ))}
          </div>
          {/* Keyed: the fields follow the period when a preset is chosen. */}
          <form
            key={`${period.from}-${period.to}`}
            method="get"
            className="flex flex-wrap items-center gap-1.5"
          >
            {Object.entries(query).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            {(["from", "to"] as const).map((name) => (
              <input
                key={name}
                type="date"
                name={name}
                aria-label={name === "from" ? "Qaysi kundan" : "Qaysi kungacha"}
                defaultValue={period[name]}
                min="2024-01-01"
                max={tashkentToday()}
                required
                className="border-border bg-card text-foreground h-9 rounded-full border px-3 text-sm tabular-nums dark:[color-scheme:dark]"
              />
            ))}
            <button
              className={cn(
                buttonVariants({
                  variant: period.preset ? "outline" : "primary",
                  size: "sm",
                }),
              )}
            >
              Koʻrsatish
            </button>
          </form>
          {exportAs ? (
            <a
              href={`/api/admin/export?${new URLSearchParams({ ...query, report: exportAs, from: period.from, to: period.to })}`}
              download
              className="text-foreground text-sm underline underline-offset-4"
            >
              Excel uchun yuklab olish
            </a>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}

export function Panel({
  title,
  hint,
  children,
  className,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "border-border bg-card min-w-0 rounded-xl border p-5",
        className,
      )}
    >
      <h2 className="text-foreground text-sm font-semibold">{title}</h2>
      {hint ? (
        <p className="text-muted-foreground mt-1 text-xs">{hint}</p>
      ) : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export interface Bar {
  label: string;
  value: number;
  href?: { pathname: string; query?: Record<string, string> };
  note?: string;
}

/** Bars with each row's share of [whole] (default: the rows' sum); a row may
 * lead to its own page. */
export function ShareBars({ items, whole }: { items: Bar[]; whole?: number }) {
  if (items.length === 0)
    return (
      <p className="text-muted-foreground text-sm">Hozircha maʼlumot yoʻq.</p>
    );
  const max = Math.max(1, ...items.map((i) => i.value));
  const total = whole ?? items.reduce((sum, i) => sum + i.value, 0);
  return (
    <ul className="space-y-3">
      {items.map((item, i) => (
        <li key={`${item.label}-${i}`}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            {item.href ? (
              <Link
                href={item.href}
                className="text-foreground min-w-0 truncate underline decoration-[var(--border)] underline-offset-4 hover:decoration-current"
              >
                {item.label}
              </Link>
            ) : (
              <span className="text-foreground min-w-0 truncate">
                {item.label}
              </span>
            )}
            <span className="text-muted-foreground shrink-0 font-mono text-xs tabular-nums">
              {groupNumber(item.value)} ·{" "}
              {item.note ?? share(item.value, total)}
            </span>
          </div>
          <div className="bg-muted mt-1 h-1.5 rounded-full">
            {item.value > 0 ? (
              <div
                className="h-1.5 rounded-full bg-[var(--chart-series)]"
                style={{ width: `${Math.max(1, (item.value / max) * 100)}%` }}
              />
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Steps people go through; each is a share of the first. */
export function Funnel({ steps }: { steps: Bar[] }) {
  return <ShareBars items={steps} whole={steps[0]?.value ?? 0} />;
}

export function InsightsError() {
  return (
    <ErrorState
      title={adminStrings.loadError}
      description="Statistika bazasi hali yangilanmagan boʻlishi mumkin: Dokployʼda yolla → supabase uchun Deploy bosilganini tekshiring."
    />
  );
}

export const num = (n: number) => (
  <span className="font-mono text-xs whitespace-nowrap tabular-nums">
    {groupNumber(n)}
  </span>
);

/** "Oldingi davrga nisbatan +12%", or nothing to compare with. */
export const against = (now: number, before: number) => {
  const c = change(now, before);
  return c ? `Oldingi davrga nisbatan ${c}` : undefined;
};

/** An amount in soʻm, kept on one line. */
export const Sum = ({ n }: { n: number }) => (
  <span className="font-mono text-xs whitespace-nowrap tabular-nums">
    {n < 0 ? "−" : ""}
    {groupNumber(Math.abs(n))} soʻm
  </span>
);
