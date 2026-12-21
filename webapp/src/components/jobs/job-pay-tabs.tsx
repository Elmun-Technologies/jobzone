"use client";

import { Map, CalendarDays } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { jobsHref } from "@/lib/job-search";
import { cn } from "@/lib/utils";

export function JobPayTabs({ daily }: { daily: boolean }) {
  const t = useTranslations("explore.map");
  const nav = useTranslations("nav");
  const params = useSearchParams();
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav
          aria-label={t("scopeLabel")}
          className="bg-muted inline-flex max-w-full gap-1 rounded-full p-1"
        >
          {(["regular", "daily"] as const).map((scope) => {
            const isDaily = scope === "daily";
            const selected = isDaily === daily;
            // Do not carry an amount in one pay unit into the other.
            const href = jobsHref("/jobs", params.toString(), {
              pay: isDaily ? "daily" : "",
              ...(!selected
                ? { salaryMin: "", salaryMax: "", salaryPeriods: "" }
                : {}),
            });
            return (
              <Link
                key={scope}
                href={href}
                aria-current={selected ? "page" : undefined}
                scroll={false}
                prefetch={false}
                className={cn(
                  "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full px-3 text-center text-[13px] leading-tight font-semibold sm:px-4 sm:text-sm",
                  selected
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {isDaily && (
                  <CalendarDays aria-hidden className="size-4 shrink-0" />
                )}
                {t(scope)}
              </Link>
            );
          })}
        </nav>
        <Link
          href={daily ? "/explore?pay=daily" : "/explore"}
          aria-label={nav("mapLong")}
          prefetch={false}
          className="bg-card border-border hover:border-foreground/40 inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border px-3 text-sm font-semibold"
        >
          <Map className="size-4" aria-hidden />
          <span className="hidden sm:inline">{nav("mapLong")}</span>
        </Link>
      </div>
      {daily && (
        <p className="text-muted-foreground mt-2 text-sm leading-snug">
          {t("dailyNote")}{" "}
          <Link
            className="text-foreground font-bold underline"
            href="/jobs/shifts"
          >
            Yolla Smena →
          </Link>
        </p>
      )}
    </div>
  );
}
