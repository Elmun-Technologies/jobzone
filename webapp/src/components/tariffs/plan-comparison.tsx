"use client";

import { Check, ChevronDown, Info, Minus, MoveHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import {
  FEATURE_ORDER,
  planFeatures,
  TOTAL_LIMIT_FEATURES,
  type Plan,
  type PlanFeature,
} from "@/lib/subscriptions";
import { cn } from "@/lib/utils";

type Cell = PlanFeature | undefined;

function sameBenefit(a: Cell, b: Cell) {
  if (!a || !b) return a === b;
  if (a.live !== b.live || a.value.kind !== b.value.kind) return false;
  return (
    a.value.kind !== "limit" ||
    (b.value.kind === "limit" && a.value.count === b.value.count)
  );
}

function Benefit({ feature }: { feature: Cell }) {
  const t = useTranslations("tariffs");
  if (!feature) {
    return (
      <>
        <Minus aria-hidden className="text-muted-foreground mx-auto size-4" />
        <span className="sr-only">{t("compare.missing")}</span>
      </>
    );
  }

  const { key, value, live } = feature;
  return (
    <>
      {value.kind === "limit" ? (
        t(TOTAL_LIMIT_FEATURES.has(key) ? "totalCount" : "perMonthCount", {
          count: value.count,
        })
      ) : value.kind === "unlimited" ? (
        t("unlimited")
      ) : live ? (
        <>
          <Check
            aria-hidden
            className="text-primary-ink mx-auto size-5"
            strokeWidth={2.5}
          />
          <span className="sr-only">{t("compare.included")}</span>
        </>
      ) : null}
      {!live && (
        <span className="text-muted-foreground block text-xs font-medium">
          {t("soon")}
        </span>
      )}
    </>
  );
}

function FeatureLabel({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return (
    <th
      scope="row"
      className="border-border bg-card group-hover:bg-muted sticky left-0 z-10 border-r px-3 text-left sm:px-5"
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded(!expanded)}
        className="focus-visible:outline-ring flex min-h-12 w-full cursor-pointer items-center justify-between gap-2 rounded-lg py-2 text-left leading-snug font-semibold focus-visible:outline-2"
      >
        {title}
        <Info
          aria-hidden
          className={cn(
            "size-4 shrink-0",
            expanded ? "text-primary-ink" : "text-muted-foreground",
          )}
        />
      </button>
      <p
        id={id}
        hidden={!expanded}
        className="text-muted-foreground pb-4 text-xs leading-relaxed font-normal sm:text-sm"
      >
        {description}
      </p>
    </th>
  );
}

function ComparisonHeader({ plans }: { plans: Plan[] }) {
  const t = useTranslations("tariffs");
  return (
    <thead>
      <tr className="[&>th]:bg-muted [&>th]:border-border [&>th]:sticky [&>th]:top-0 [&>th]:z-20 [&>th]:border-b [&>th]:py-4">
        <th
          scope="col"
          className="left-0 z-30! w-[min(9rem,46vw)] border-r px-3 text-left sm:w-[32%] sm:px-5"
        >
          {t("compare.features")}
        </th>
        {plans.map((plan) => (
          <th key={plan.code} scope="col" className="px-2">
            <span className="inline-flex flex-wrap items-center justify-center gap-2">
              <span aria-hidden className="flex h-4 items-end gap-0.5">
                {[6, 9, 12, 15].map((height, i) => (
                  <span
                    key={height}
                    className={cn(
                      "w-1 rounded-[1px]",
                      i <= plan.rank ? "bg-primary-ink" : "bg-foreground/15",
                    )}
                    style={{ height }}
                  />
                ))}
              </span>
              {plan.rank === 0 ? t("freePrice") : plan.name}
            </span>
          </th>
        ))}
      </tr>
    </thead>
  );
}

export function PlanComparison({
  plans,
  vars,
}: {
  plans: Plan[];
  vars: { salary: string; hours: number };
}) {
  const t = useTranslations("tariffs");
  const [expanded, setExpanded] = useState(true);
  const [differences, setDifferences] = useState(false);
  const id = useId();
  if (plans.length < 2) return null;

  // Compare full entitlements, including those inherited from cheaper plans.
  // Do not advertise catalog features omitted from every plan.
  const columns = plans.map(
    (plan) => new Map(planFeatures(plan).map((f) => [f.key, f])),
  );
  const rows = FEATURE_ORDER[plans[0].audience]
    .map((key) => ({ key, cells: columns.map((column) => column.get(key)) }))
    .filter(({ cells }) => cells.some(Boolean));
  if (!rows.length) return null;
  const visible = differences
    ? rows.filter(({ cells }) =>
        cells.some((cell) => !sameBenefit(cell, cells[0])),
      )
    : rows;

  return (
    <section
      id="compare"
      aria-label={t("compare.title")}
      className="border-border bg-card text-foreground mt-8 min-w-0 scroll-mt-24 overflow-hidden rounded-[28px] border"
    >
      <h2>
        <button
          type="button"
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="focus-visible:outline-ring flex w-full cursor-pointer items-center justify-between gap-4 p-5 text-left text-xl font-semibold tracking-[-0.035em] focus-visible:outline-2 focus-visible:-outline-offset-4 sm:p-6 sm:text-2xl"
        >
          {t("compare.title")}
          <span className="bg-muted grid size-9 shrink-0 place-items-center rounded-full">
            <ChevronDown
              aria-hidden
              className={cn(
                "size-5 motion-safe:transition-transform",
                expanded && "rotate-180",
              )}
            />
          </span>
        </button>
      </h2>
      <div id={id} hidden={!expanded}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 pb-4 sm:px-6">
          <p className="text-muted-foreground text-sm">{t("compare.hint")}</p>
          <button
            type="button"
            role="switch"
            aria-checked={differences}
            onClick={() => setDifferences(!differences)}
            className="focus-visible:outline-ring flex min-h-11 cursor-pointer items-center gap-3 rounded-lg text-left text-sm font-semibold focus-visible:outline-2"
          >
            {t("compare.differences")}
            <span
              aria-hidden
              className={cn(
                "flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5",
                differences
                  ? "bg-primary border-primary-ink"
                  : "bg-muted border-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "size-4 rounded-full motion-safe:transition-transform",
                  differences
                    ? "bg-primary-foreground translate-x-5"
                    : "bg-muted-foreground translate-x-0",
                )}
              />
            </span>
          </button>
        </div>
        {visible.length === 0 ? (
          <p
            role="status"
            className="bg-muted text-muted-foreground px-5 py-6 text-center text-sm"
          >
            {t("compare.same")}
          </p>
        ) : (
          <>
            <p className="text-muted-foreground flex items-center gap-2 px-5 pb-3 text-xs sm:hidden">
              <MoveHorizontal aria-hidden className="size-4 shrink-0" />
              {t("compare.scroll")}
            </p>
            <div
              tabIndex={0}
              role="region"
              aria-label={t("compare.features")}
              className="border-border focus-visible:outline-ring max-h-[75svh] scroll-pt-16 overflow-auto border-t focus-visible:outline-2 focus-visible:-outline-offset-2"
            >
              <table
                aria-label={t("compare.title")}
                className="relative w-full table-fixed border-separate border-spacing-0 text-center text-sm leading-snug [overflow-wrap:anywhere]"
                style={{ minWidth: `${9 + plans.length * 7.25}rem` }}
              >
                <ComparisonHeader plans={plans} />
                <tbody>
                  {visible.map(({ key, cells }) => (
                    <tr
                      key={key}
                      className="group hover:bg-muted [&:not(:last-child)>*]:border-border [&:not(:last-child)>*]:border-b"
                    >
                      <FeatureLabel
                        title={t(`features.${key}.title`, vars)}
                        description={t(`features.${key}.desc`, vars)}
                      />
                      {cells.map((cell, i) => (
                        <td
                          key={plans[i].code}
                          className="px-2 py-3 font-semibold tabular-nums"
                        >
                          <Benefit feature={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
