import { useLocale, useTranslations } from "next-intl";
import { useCallback } from "react";
import type { Job } from "@/lib/data/types";
import { salaryPill } from "@/lib/format";

// All seven periods allowed by 0012. Never guess the unit of a legacy quote.
const PERIODS = new Set([
  "hour",
  "day",
  "week",
  "month",
  "year",
  "shift",
  "task",
]);

/** Share one compact, explicit pay unit across all map renderers and cards. */
export function useMapSalary() {
  const locale = useLocale();
  const t = useTranslations("explore.map");
  return useCallback(
    (job: Job) => {
      const amount = salaryPill(job, locale);
      const period = job.salaryPeriod;
      if (!amount || !PERIODS.has(period)) return amount;
      return `${amount}/${t(`per.${period}`)}`;
    },
    [locale, t],
  );
}

export function mapJobHref(job: Job) {
  const pay = job.salaryPeriod === "day" ? "?pay=daily" : "";
  return `/jobs/${encodeURIComponent(job.id)}${pay}`;
}
