import {
  ArrowRight,
  Check,
  ChevronDown,
  Gift,
  Sparkles,
  Zap,
  Crown,
  Orbit,
  CircleDashed,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";
import { groupNumber, uzsLabel } from "@/lib/format";
import type { PlanOffer } from "@/lib/data/plan-offers";
import { priceView } from "@/lib/plan-guidance";
import {
  addedFeatures,
  planFeatures,
  TOTAL_LIMIT_FEATURES,
  type Audience,
  type Plan,
  type PlanFeature,
} from "@/lib/subscriptions";
import styles from "./tariff-showcase.module.css";

type Props = {
  plan: Plan;
  lower?: Plan;
  account: Audience | null;
  current?: Plan;
  enabled: boolean;
  offer?: PlanOffer;
  trial: boolean;
  daily: boolean;
  recommended: boolean;
  vars: { salary: string; hours: number };
};

export function PlanTile({
  plan,
  lower,
  account,
  current,
  enabled,
  offer,
  trial,
  daily,
  recommended,
  vars,
}: Props) {
  const locale = useLocale();
  const t = useTranslations("tariffs");
  const l = useTranslations("tariffs.live");
  const free = plan.rank === 0;
  const period = t("checkout.period", { days: plan.durationDays });
  const { amount, daily: approx } = priceView(plan, offer);
  const unit = uzsLabel(locale);
  const name = free ? t("freePrice") : plan.name;
  const active = current?.code === plan.code;
  const wrong = account && account !== plan.audience;
  const tone = Math.min(plan.rank, 3);
  const Icon = [CircleDashed, Zap, Orbit, Crown][tone];
  const past =
    current && current.rank > 0 && current.rank < plan.rank ? current : lower;
  const gains = addedFeatures(plan, past ?? null);
  const inherited = planFeatures(plan).filter(
    (f) => !gains.some((g) => g.key === f.key),
  );
  const starter =
    plan.audience === "seeker" ? ["explore", "cv", "saved"] : ["inbox", "chat"];
  const base = free ? starter : [];
  const href = free
    ? plan.audience === "employer"
      ? "/employer/jobs/new"
      : "/jobs"
    : wrong
      ? `/tariflar?for=${account}`
      : `/tariflar/${plan.code}`;
  const label = free
    ? t(plan.audience === "employer" ? "freeCtaEmployer" : "freeCtaSeeker")
    : !enabled
      ? t("soon")
      : wrong
        ? l("other")
        : active
          ? t("mine.renew")
          : trial && !offer
            ? t("trialCta", { days: plan.trialDays })
            : current && current.rank > plan.rank
              ? l("later")
              : current
                ? l("move", { plan: name })
                : l("pick", { plan: name });
  const badge = active
    ? l("mine")
    : recommended
      ? l("best")
      : offer
        ? `−${offer.percentOff}%`
        : trial
          ? l("trialDays", { days: plan.trialDays })
          : null;
  const feature = (f: PlanFeature) => {
    const before = past?.entitlements[f.key];
    const increase = (value: string | number) =>
      typeof before === "number" &&
      before > 0 &&
      (typeof value === "string" || value > before)
        ? l("more", { from: before, to: value })
        : value;
    const currentValue =
      f.value.kind === "unlimited"
        ? increase(t("unlimited"))
        : f.value.kind === "limit"
          ? t(
              TOTAL_LIMIT_FEATURES.has(f.key) ? "totalCount" : "perMonthCount",
              { count: increase(f.value.count) },
            )
          : null;
    return (
      <li key={f.key}>
        <Check size={15} strokeWidth={3} aria-hidden />
        <span>
          {f.key === "early_access" && vars.hours > 0
            ? l("early", vars)
            : t(`features.${f.key}.title`, vars)}
          {currentValue && <b>{currentValue}</b>}
          {!f.live && <b>{t("soon")}</b>}
        </span>
      </li>
    );
  };
  return (
    <article
      id={`plan-${plan.code}`}
      className={styles.tile}
      data-tone={tone}
      data-recommended={recommended}
      aria-labelledby={`title-${plan.code}`}
    >
      <div className={styles.head}>
        <div className={styles.planTitle}>
          <Icon aria-hidden size={24} strokeWidth={1.9} />
          <h2 id={`title-${plan.code}`}>{name}</h2>
          {badge && <span>{badge}</span>}
        </div>
        <p className={styles.tagline}>
          {t.has(`tagline.${plan.code}`)
            ? t(`tagline.${plan.code}`)
            : t("title")}
        </p>
        <div className={styles.money}>
          <div key={daily ? "day" : "period"} className={styles.amount}>
            {offer && !daily && <del>{groupNumber(plan.priceUzs)}</del>}
            <strong>
              {daily && !free
                ? `≈ ${groupNumber(approx)}`
                : groupNumber(amount)}
            </strong>
            <span>
              {unit}
              {!free && (daily ? ` ${l("perDay")}` : ` / ${period}`)}
            </span>
          </div>
          <p>
            {free
              ? l("noCard")
              : daily
                ? l("total", {
                    days: plan.durationDays,
                    amount: `${groupNumber(amount)} ${unit}`,
                  })
                : offer
                  ? l("save", {
                      amount: `${groupNumber(plan.priceUzs - amount)} ${unit}`,
                    })
                  : l("oneTime")}
          </p>
        </div>
        {!free && !enabled ? (
          <span aria-disabled="true" className={styles.cta}>
            {label}
          </span>
        ) : (
          <Link className={styles.cta} href={href}>
            {trial && !offer && <Gift aria-hidden size={16} />} {label}{" "}
            <ArrowRight aria-hidden size={15} />
          </Link>
        )}
      </div>
      <div className={styles.details}>
        {trial && (
          <p className={styles.trial}>
            <Gift aria-hidden size={16} />
            {offer
              ? l("trialAlternative", { days: plan.trialDays })
              : l("newMembers")}
          </p>
        )}
        <h3>
          {past && gains.length > 0 ? (
            <>
              <Sparkles size={15} aria-hidden />
              {l("diff", { plan: past.rank ? past.name : t("freePrice") })}
            </>
          ) : (
            l("includes")
          )}
        </h3>
        <ul>
          {base.map((k) => (
            <li key={k}>
              <Check size={15} strokeWidth={3} aria-hidden />
              <span>{l(k)}</span>
            </li>
          ))}
          {gains.map(feature)}
        </ul>
        {inherited.length > 0 && (
          <details className={styles.extra}>
            <summary>
              {l("extras", { count: inherited.length })}{" "}
              <ChevronDown aria-hidden size={15} />
            </summary>
            <ul>{inherited.map(feature)}</ul>
          </details>
        )}
      </div>
    </article>
  );
}
