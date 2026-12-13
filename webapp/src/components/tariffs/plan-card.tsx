import { Check, Layers } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { groupNumber, keepFiguresTogether, uzsLabel } from "@/lib/format";
import {
  addedFeatures,
  type Plan,
  type PlanFeature,
  TOTAL_LIMIT_FEATURES,
} from "@/lib/subscriptions";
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
          {t(`features.${feature.key}.title`)}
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

/**
 * A plan on the pricing page. A paid plan lists only what it adds over the
 * plan below it, under an "everything in <lower>" line, so the four cards read
 * as a ladder rather than four long, mostly identical lists.
 */
export async function PlanCard({
  plan,
  lower,
  locale,
  popular,
  current,
  enabled,
  vars,
}: {
  plan: Plan;
  lower: Plan | null;
  locale: string;
  popular: boolean;
  current: boolean;
  enabled: boolean;
  vars: { salary: string; hours: number };
}) {
  const t = await getTranslations("tariffs");
  const features = addedFeatures(plan, lower);
  const free = plan.rank === 0;
  const freeHref =
    plan.audience === "employer" ? "/employer/jobs/new" : "/jobs";

  return (
    <article
      className={cn(
        "bg-card flex flex-col rounded-[28px] border p-6",
        popular ? "border-primary" : "border-border",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <PlanMark rank={plan.rank} />
          <h2 className="text-foreground text-2xl font-light tracking-[-0.04em]">
            {plan.name}
          </h2>
        </div>
        {current ? (
          <span className="bg-foreground text-background rounded-full px-2.5 py-1 text-xs font-bold">
            {t("current")}
          </span>
        ) : popular ? (
          <span className="bg-primary text-primary-foreground rounded-full px-2.5 py-1 text-xs font-bold">
            {t("popular")}
          </span>
        ) : null}
      </div>

      <p className="mt-4">
        <span className="text-foreground text-3xl font-bold tabular-nums">
          {free ? t("freePrice") : formatUzs(plan.priceUzs, locale)}
        </span>
        {!free ? (
          <span className="text-muted-foreground text-sm">
            {" "}
            {t("perMonth")}
          </span>
        ) : null}
      </p>
      <p className="text-muted-foreground mt-1 text-sm">
        {t(`tagline.${plan.code}`)}
      </p>

      {lower && lower.rank > 0 ? (
        <p className="bg-muted text-foreground mt-5 flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm font-semibold">
          <Layers aria-hidden="true" className="text-primary-ink size-4" />
          {t("everythingIn", { plan: lower.name })}
        </p>
      ) : null}

      <ul className="divide-border mt-2 flex-1 divide-y">
        {features.map((f) => (
          <FeatureRow key={f.key} feature={f} vars={vars} />
        ))}
      </ul>

      <div className="mt-5 grid gap-2">
        {free ? (
          <Link
            href={freeHref}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
          >
            {plan.audience === "employer"
              ? t("freeCtaEmployer")
              : t("freeCtaSeeker")}
          </Link>
        ) : enabled ? (
          <Link
            href={`/tariflar/${plan.code}`}
            className={cn(
              buttonVariants({
                variant: popular ? "primary" : "ink",
                size: "lg",
              }),
            )}
          >
            {plan.trialDays > 0
              ? t("trialCta", { days: plan.trialDays })
              : t("choose", { plan: plan.name })}
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "opacity-60",
            )}
          >
            {t("soon")}
          </span>
        )}
      </div>
    </article>
  );
}
