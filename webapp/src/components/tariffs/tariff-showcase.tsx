"use client";

import {
  ArrowRight,
  BriefcaseBusiness,
  ChevronDown,
  Gift,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  UserRound,
} from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Link } from "@/i18n/navigation";
import type { PlanOffer } from "@/lib/data/plan-offers";
import { groupNumber, uzsLabel } from "@/lib/format";
import { countdown, matchingPlan, nextUpgrade } from "@/lib/plan-guidance";
import { addedFeatures, type Audience, type Plan } from "@/lib/subscriptions";
import { PlanReturn } from "./plan-return";
import { PlanTile } from "./plan-tile";
import styles from "./tariff-showcase.module.css";

type Props = {
  plans: Plan[];
  audience: Audience;
  account: Audience | null;
  current: string | null;
  enabled: boolean;
  canTrial: boolean;
  offers: PlanOffer[];
  initialTime: number;
  vars: { salary: string; hours: number };
};

function Campaign({
  audience,
  current,
  next,
  offer,
  trial,
  now,
  vars,
  enabled,
  canBuy,
}: {
  audience: Audience;
  current?: Plan;
  next?: Plan;
  offer?: PlanOffer;
  trial: boolean;
  now: number;
  vars: Props["vars"];
  enabled: boolean;
  canBuy: boolean;
}) {
  const t = useTranslations("tariffs");
  const l = useTranslations("tariffs.live");
  const locale = useLocale();
  const plan = next?.name ?? "";
  const upgrade =
    next && addedFeatures(next, current ?? null).find((f) => f.live);
  const value = upgrade?.value.kind === "limit" ? upgrade.value.count : null;
  let label = enabled ? "Yolla" : l("preview");
  let accent = audience === "seeker" ? l("titleSeeker") : l("titleEmployer");
  let title = "";
  let body = audience === "seeker" ? l("leadSeeker") : l("leadEmployer");
  if (offer) {
    label = l("promo");
    title = l("onPlan", { plan });
    accent = l("off", { percent: offer.percentOff });
    body = l("promoNote", {
      amount: `${groupNumber(offer.listPrice - offer.amount)} ${uzsLabel(locale)}`,
    });
  } else if (trial && next) {
    label = l("trial");
    title = l("trialPlan", { plan });
    accent = l("trialDays", { days: next.trialDays });
    body = l("firstOnly");
  } else if (next && canBuy && upgrade) {
    label = l("next");
    title = l("heroNext", { plan });
    accent =
      upgrade.key === "early_access" && vars.hours
        ? l("early", vars)
        : (value ? `${value} · ` : "") +
          t(`features.${upgrade.key}.title`, vars);
    body = t(`features.${upgrade.key}.desc`, vars);
  } else if (current && current.rank > 0 && !next) {
    label = l("activePlan");
    accent = current.name;
    body = l("noRenew");
  }
  const clock = offer ? countdown(offer.validUntil, now) : null;
  const Icon = offer ? Tag : trial ? Gift : Sparkles;
  const action =
    next && canBuy
      ? { href: `/tariflar/${next.code}`, name: l("view", { plan }) }
      : current && current.rank > 0 && !next
        ? { href: "/account/tarif", name: l("manage") }
        : null;
  return (
    <div className={styles.hero} data-sale={!!offer}>
      <div aria-hidden className={styles.stars} />
      <div aria-hidden className={styles.rays} />
      <Image
        src="/images/tariff-boost.webp"
        width={920}
        height={920}
        alt=""
        unoptimized
        priority
        className={styles.art}
      />
      <div className={styles.pitch} key={label + plan}>
        <span className={styles.label}>
          <Icon size={14} aria-hidden />
          {label}
        </span>
        <h2>
          {title && <>{title} </>}
          <em>{accent}</em>
        </h2>
        <p>{body}</p>
        {action ? (
          <Link href={action.href} className={styles.heroAction}>
            {action.name} <ArrowRight size={16} aria-hidden />
          </Link>
        ) : (
          <a href="#plans" className={styles.heroAction}>
            {l("seePlans")} <ArrowRight size={16} aria-hidden />
          </a>
        )}
      </div>
      {clock && (
        <div role="timer" aria-label={l("until")} className={styles.countdown}>
          <span>{l("until")}</span>
          <div>
            {(["days", "hours", "minutes", "seconds"] as const).map((key) => (
              <div key={key}>
                <strong>{String(clock[key]).padStart(2, "0")}</strong>
                <small>{l(key)}</small>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const goals = ["early_access", "resume_views", "resume_broadcast"];
export function TariffShowcase({
  plans,
  audience,
  account,
  current,
  enabled,
  canTrial,
  offers,
  initialTime,
  vars,
}: Props) {
  const t = useTranslations("tariffs");
  const l = useTranslations("tariffs.live");
  const [now, setNow] = useState(initialTime);
  const [daily, setDaily] = useState(false);
  const [guide, setGuide] = useState(false);
  const [goal, setGoal] = useState("");
  const [contacts, setContacts] = useState("10");
  const mine = plans.find((p) => p.code === current);
  const canBuy = enabled && (!account || account === audience);
  const liveOffers = canBuy
    ? offers.filter((o) => Date.parse(o.validUntil) > now)
    : [];
  const ticking = liveOffers.length > 0;
  useEffect(() => {
    if (!ticking) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [ticking]);
  const offerFor = (p: Plan) =>
    liveOffers.find((o) => o.planCode === p.code && p.priceUzs === o.listPrice);
  const trialFor = (p: Plan) =>
    canBuy && canTrial && !mine?.rank && p.rank > 0 && p.trialDays > 0;
  const higher = plans.filter((p) => p.rank > (mine?.rank ?? 0));
  const next =
    higher.find(offerFor) ?? higher.find(trialFor) ?? nextUpgrade(plans, mine);
  const count = Number(contacts);
  const match =
    audience === "employer"
      ? count > 0
        ? matchingPlan(plans, "candidate_contacts", count)
        : undefined
      : matchingPlan(plans, goal);
  const freeName = (plan: Plan) =>
    plan.rank === 0 ? t("freePrice") : plan.name;
  const choices = goals.filter((g) => matchingPlan(plans, g));
  const adjust = (n: number) =>
    setContacts(String(Math.max(1, Math.min(99999, n))));
  const other = account !== null && account !== audience;

  return (
    <>
      <Campaign
        audience={audience}
        current={mine}
        next={next}
        offer={next && offerFor(next)}
        trial={!!next && trialFor(next)}
        now={now}
        enabled={enabled}
        canBuy={canBuy}
        vars={vars}
      />
      {audience === "employer" && enabled && !other && (
        <PlanReturn
          options={plans
            .filter((p) => p.priceUzs > 0)
            .map((p) => ({
              code: p.code,
              price: offerFor(p)?.amount ?? p.priceUzs,
              name: p.name,
              durationDays: p.durationDays,
            }))}
        />
      )}
      {plans.length > 0 && (
        <>
          <div className={styles.strip}>
            {!enabled ? (
              <span>{t("disabled")}</span>
            ) : other ? (
              <Link href={`/tariflar?for=${account}`}>
                {l("otherNote")} {l("other")}{" "}
                <ArrowRight size={15} aria-hidden />
              </Link>
            ) : (
              <span>
                <ShieldCheck size={16} aria-hidden />
                {l("noRenew")}
              </span>
            )}
            {plans.length > 1 && enabled && !other && (
              <a href="#compare" className={styles.compare}>
                {l("compare")} <ChevronDown size={15} aria-hidden />
              </a>
            )}
            {!other && (
              <button
                type="button"
                aria-expanded={guide}
                aria-controls="plan-guide"
                onClick={() => setGuide(!guide)}
              >
                <Sparkles size={15} aria-hidden />
                {l("help")}
                <ChevronDown size={15} aria-hidden />
              </button>
            )}
          </div>
          <div id="plan-guide" hidden={!guide}>
            {guide && (
              <div className={styles.guide}>
                {audience === "seeker" ? (
                  <label>
                    {l("goal")}
                    <select
                      value={goal}
                      onChange={(e) => setGoal(e.target.value)}
                    >
                      <option value="">{l("explore")}</option>
                      {choices.map((key) => (
                        <option value={key} key={key}>
                          {t(`features.${key}.title`, vars)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div>
                    <label htmlFor="contact-count">{l("contacts")}</label>
                    <div className={styles.stepper}>
                      <button
                        type="button"
                        aria-label="−1"
                        disabled={count <= 1}
                        onClick={() => adjust(count - 1)}
                      >
                        <Minus size={16} />
                      </button>
                      <input
                        id="contact-count"
                        type="text"
                        inputMode="numeric"
                        value={contacts}
                        onChange={(e) =>
                          setContacts(
                            e.target.value.replace(/\D/g, "").slice(0, 5),
                          )
                        }
                        onBlur={() => adjust(count)}
                      />
                      <button
                        type="button"
                        aria-label="+1"
                        disabled={count >= 99999}
                        onClick={() => adjust(count + 1)}
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  </div>
                )}
                <div aria-live="polite" className={styles.result}>
                  {match ? (
                    <>
                      <strong>{l("matches", { plan: freeName(match) })}</strong>
                      <a href={`#plan-${match.code}`}>
                        {l("view", { plan: freeName(match) })}
                        <ArrowRight size={15} aria-hidden />
                      </a>
                    </>
                  ) : (
                    l("noMatch")
                  )}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      <div className={styles.heading} id="plans">
        <h1>{t("title")}</h1>
        <nav aria-label={t("title")} className={styles.pill}>
          {(["seeker", "employer"] as const).map((a) => (
            <Link
              href={`/tariflar?for=${a}`}
              key={a}
              aria-current={a === audience ? "page" : undefined}
            >
              {a === "seeker" ? (
                <UserRound size={15} aria-hidden />
              ) : (
                <BriefcaseBusiness size={15} aria-hidden />
              )}
              {l(a)}
            </Link>
          ))}
        </nav>
        {plans.some((p) => p.rank > 0) && (
          <div className={styles.pill} role="group" aria-label={l("billing")}>
            <button
              type="button"
              aria-pressed={!daily}
              onClick={() => setDaily(false)}
            >
              {l("full")}
            </button>
            <button
              type="button"
              aria-pressed={daily}
              onClick={() => setDaily(true)}
            >
              {l("daily")}
            </button>
          </div>
        )}
      </div>
      {daily && <p className={styles.explain}>{l("onePeriod")}</p>}
      {plans.length === 0 ? (
        <div className={styles.empty}>
          <Search size={22} aria-hidden />
          <p>{l("unavailable")}</p>
          <button type="button" onClick={() => window.location.reload()}>
            {l("retry")}
          </button>
        </div>
      ) : (
        <div className={styles.grid}>
          {plans.map((plan, index) => (
            <PlanTile
              key={plan.code}
              plan={plan}
              lower={plans[index - 1]}
              account={account}
              current={mine}
              offer={offerFor(plan)}
              trial={trialFor(plan)}
              enabled={enabled}
              daily={daily}
              recommended={guide && match === plan}
              vars={vars}
            />
          ))}
        </div>
      )}
    </>
  );
}
