import { buttonVariants } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/states";
import { Link } from "@/i18n/navigation";
import { PERIODS, periodLabel, share } from "@/lib/admin/insights";
import { adminStrings } from "@/lib/admin/strings";
import { groupNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "traffic", label: "Trafik", href: "/admin/analytics" },
  { key: "jobs", label: "Ishlar", href: "/admin/analytics/jobs" },
  {
    key: "seekers",
    label: "Ish izlovchilar",
    href: "/admin/analytics/seekers",
  },
  {
    key: "employers",
    label: "Ish beruvchilar",
    href: "/admin/analytics/employers",
  },
] as const;

/** Heading, section tabs and the period switch of every statistics page. */
export function InsightsHeader({
  tab,
  title,
  hint,
  days,
  pathname,
  query = {},
}: {
  tab: (typeof TABS)[number]["key"];
  title: string;
  hint?: React.ReactNode;
  days: number;
  /** The page itself, for the period links. */
  pathname: string;
  query?: Record<string, string>;
}) {
  return (
    <header className="space-y-4">
      <nav aria-label="Statistika boʻlimlari" className="-mx-1 overflow-x-auto">
        <ul className="flex w-max gap-1 px-1">
          {TABS.map((t) => (
            <li key={t.key}>
              <Link
                href={{ pathname: t.href, query: days === 30 ? {} : { days } }}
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-foreground text-[clamp(1.5rem,3vw,2.25rem)] leading-[1.1] font-light tracking-[-0.04em] text-balance">
            {title}
          </h1>
          {hint ? (
            <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
              {hint}
            </p>
          ) : null}
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Davr">
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={{
                pathname,
                query: { ...query, ...(p === 30 ? {} : { days: String(p) }) },
              }}
              aria-current={p === days ? "true" : undefined}
              className={cn(
                buttonVariants({
                  variant: p === days ? "primary" : "outline",
                  size: "sm",
                }),
              )}
            >
              {periodLabel(p)}
            </Link>
          ))}
        </div>
      </div>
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
