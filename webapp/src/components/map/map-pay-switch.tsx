import { CalendarDays } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** Keep explicit camera links and remove the monthly shortcut in daily mode. */
function scopeHref({ search, hash }: Location, daily: boolean) {
  const params = new URLSearchParams(search);
  if (daily) {
    params.set("pay", "daily");
    params.delete("minSalary");
  } else params.delete("pay");
  return `/explore${params.size ? `?${params}` : ""}${hash}`;
}

export function MapPaySwitch({ daily }: { daily: boolean }) {
  const t = useTranslations("explore.map");
  // The map is client-only and remounted when the server feed changes.
  const [hrefs] = useState(() => ({
    regular: scopeHref(window.location, false),
    daily: scopeHref(window.location, true),
  }));
  return (
    <nav
      aria-label={t("scopeLabel")}
      className="bg-card border-border lg:bg-muted flex shrink-0 gap-1 rounded-full border p-1 shadow-sm lg:border-0 lg:shadow-none"
    >
      {(["regular", "daily"] as const).map((scope) => {
        const selected = daily === (scope === "daily");
        return (
          <Link
            key={scope}
            href={hrefs[scope]}
            aria-current={selected ? "page" : undefined}
            prefetch={false}
            scroll={false}
            className={cn(
              "focus-visible:ring-ring flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-center text-[13px] leading-tight font-bold transition-colors outline-none focus-visible:ring-2 lg:min-h-9 lg:flex-none lg:whitespace-nowrap",
              selected
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {scope === "daily" && (
              <CalendarDays aria-hidden className="size-4 shrink-0" />
            )}
            {t(scope)}
          </Link>
        );
      })}
    </nav>
  );
}
