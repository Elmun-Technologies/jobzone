import { Link } from "@/i18n/navigation";
import { CountUp } from "@/components/ui/count-up";

/**
 * KPI tile: a big, light, grouped number (counting up as it scrolls in)
 * over a muted label, tabular figures so rows align. Pass `href`
 * to make the tile a link to wherever that number is explained (e.g. a
 * balance tile linking to the wallet).
 */
export function StatCard({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: number;
  hint?: string;
  href?: string;
}) {
  const content = (
    <>
      <p className="text-foreground text-2xl font-light tracking-[-0.04em] tabular-nums min-[400px]:text-3xl sm:text-5xl">
        <CountUp value={value} />
      </p>
      <p className="text-muted-foreground mt-1 text-xs leading-snug sm:text-sm">
        {label}
      </p>
      {hint ? (
        <p className="text-muted-foreground mt-0.5 text-xs">{hint}</p>
      ) : null}
    </>
  );
  if (href) {
    return (
      <Link
        href={href}
        className="border-border bg-card hover:border-foreground/25 dark:bg-muted dark:hover:bg-muted/70 block h-full rounded-xl border p-3.5 transition-colors sm:rounded-2xl sm:p-5"
      >
        {content}
      </Link>
    );
  }
  return (
    <div className="border-border bg-card dark:bg-muted h-full rounded-xl border p-3.5 sm:rounded-2xl sm:p-5">
      {content}
    </div>
  );
}
