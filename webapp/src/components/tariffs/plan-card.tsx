import { Check } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { groupNumber, keepFiguresTogether, uzsLabel } from "@/lib/format";
import { type PlanFeature, TOTAL_LIMIT_FEATURES } from "@/lib/subscriptions";
import { cn } from "@/lib/utils";

/** The four-bar mark: how far up the ladder a plan is (rank 0–3). */
export function PlanMark({
  rank,
  className,
}: {
  rank: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex h-7 items-end gap-[3px]", className)}
    >
      {[10, 16, 22, 28].map((h, i) => (
        <span
          key={h}
          style={{ height: h }}
          className={cn(
            "w-[7px] rounded-[2.5px]",
            i <= rank ? "bg-primary" : "bg-foreground/15",
          )}
        />
      ))}
    </span>
  );
}

export function formatUzs(amount: number, locale: string): string {
  return keepFiguresTogether(`${groupNumber(amount)} ${uzsLabel(locale)}`);
}

/** One feature line: title, why it matters, and its value or "coming soon". */
export async function FeatureRow({
  feature,
  vars,
}: {
  feature: PlanFeature;
  vars: { salary: string; hours: number };
}) {
  const t = await getTranslations("tariffs");
  const value =
    feature.value.kind === "unlimited"
      ? t("unlimited")
      : feature.value.kind === "limit"
        ? t(
            TOTAL_LIMIT_FEATURES.has(feature.key)
              ? "totalCount"
              : "perMonthCount",
            { count: feature.value.count },
          )
        : null;
  return (
    <li className="flex gap-3 py-3">
      <Check
        aria-hidden="true"
        className={cn(
          "mt-0.5 size-[18px] shrink-0",
          feature.live ? "text-primary-ink" : "text-muted-foreground",
        )}
      />
      <div className="min-w-0 flex-1">
        <p className="text-foreground text-[15px] font-semibold">
          {t(`features.${feature.key}.title`, vars)}
        </p>
        <p className="text-muted-foreground mt-0.5 text-sm leading-snug">
          {t(`features.${feature.key}.desc`, vars)}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {value ? (
            <span className="bg-primary/15 text-primary-ink rounded-full px-2.5 py-0.5 text-xs font-bold">
              {value}
            </span>
          ) : null}
          {!feature.live ? (
            <span className="border-border text-muted-foreground rounded-full border border-dashed px-2.5 py-0.5 text-xs font-semibold">
              {t("soon")}
            </span>
          ) : null}
        </div>
      </div>
    </li>
  );
}
