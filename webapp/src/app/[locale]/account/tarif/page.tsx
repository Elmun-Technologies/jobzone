import type { Metadata } from "next";
import { CheckCircle2, Clock } from "lucide-react";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PlanMark, formatUzs } from "@/components/tariffs/plan-card";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { Link } from "@/i18n/navigation";
import { subscriptionState } from "@/lib/admin/subscription-plans";
import { getCurrentUser } from "@/lib/auth/user";
import {
  getMySubscription,
  getMySubscriptionHistory,
  getPlans,
  getSubscriptionSettings,
} from "@/lib/data/subscriptions";
import { formatDate } from "@/lib/format";
import { planFeatures } from "@/lib/subscriptions";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tariffs" });
  return { title: t("mine.title"), robots: { index: false } };
}

// Auth-gated, per-user page (see the static-prerender note in CLAUDE.md).
export const dynamic = "force-dynamic";

/**
 * "My plan": what the person has now and until when, what it gives, and their
 * payments. The gateways send the payer back here with `?paid=1`; until the
 * callback has settled the order it shows as being checked.
 */
export default async function MyTariffPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ paid?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { paid } = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/sign-in?next=/${locale}/account/tarif`);

  const t = await getTranslations("tariffs");
  const [mine, history, plans, settings] = await Promise.all([
    getMySubscription(),
    getMySubscriptionHistory(),
    getPlans(),
    getSubscriptionSettings(),
  ]);
  const plan = plans.find((p) => p.code === mine?.planCode) ?? null;
  const planName = (code: string) =>
    plans.find((p) => p.code === code)?.name ?? code;
  const latest = history.orders[0];
  const now = new Date();
  const vars = {
    salary: formatUzs(settings.premiumSalaryUzs, locale),
    hours: settings.earlyAccessHours,
  };

  let banner: { tone: "ok" | "wait"; text: string } | null = null;
  if (paid === "trial") banner = { tone: "ok", text: t("mine.trialOk") };
  else if (paid === "wallet") banner = { tone: "ok", text: t("mine.paidOk") };
  else if (paid === "1")
    banner =
      latest?.status === "paid"
        ? { tone: "ok", text: t("mine.paidOk") }
        : { tone: "wait", text: t("mine.paidPending") };

  const audience = mine?.audience ?? "seeker";
  const free = !mine || mine.rank === 0;

  return (
    <Container className="max-w-2xl py-10">
      <h1 className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {t("mine.title")}
      </h1>

      {banner ? (
        <p
          role="status"
          className={cn(
            "mt-6 flex items-start gap-2 rounded-2xl px-4 py-3 text-sm",
            banner.tone === "ok"
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              : "bg-muted text-foreground",
          )}
        >
          {banner.tone === "ok" ? (
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
          ) : (
            <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          )}
          {banner.text}
        </p>
      ) : null}

      {!settings.enabled ? (
        <p className="border-border bg-muted text-foreground mt-6 rounded-2xl border px-4 py-3 text-sm">
          {t("mine.disabled")}
        </p>
      ) : null}

      <section className="bg-card border-border mt-6 rounded-[28px] border p-6">
        <p className="text-muted-foreground text-sm font-semibold">
          {t("mine.current")}
        </p>
        <div className="mt-2 flex items-center gap-3">
          <PlanMark rank={mine?.rank ?? 0} />
          <h2 className="text-foreground text-3xl font-light tracking-[-0.045em]">
            {free ? t("mine.free") : mine?.name}
          </h2>
        </div>
        {!free && mine?.endsAt ? (
          <p className="text-muted-foreground mt-2 text-sm">
            {t("mine.until", { date: formatDate(mine.endsAt) })}
          </p>
        ) : null}

        {plan && planFeatures(plan).length > 0 ? (
          <>
            <p className="text-foreground mt-5 text-sm font-semibold">
              {t("mine.gives")}
            </p>
            <ul className="mt-2 grid gap-2">
              {planFeatures(plan).map((f) => (
                <li key={f.key} className="text-foreground text-sm">
                  · {t(`features.${f.key}.title`, vars)}
                  {!f.live ? (
                    <span className="text-muted-foreground">
                      {" "}
                      · {t("soon")}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <div className="mt-6 flex flex-wrap gap-2">
          {!free && plan ? (
            <Link
              href={`/tariflar/${plan.code}`}
              className={cn(buttonVariants({ variant: "ink", size: "md" }))}
            >
              {t("mine.renew")}
            </Link>
          ) : null}
          <Link
            href={`/tariflar?for=${audience}`}
            className={cn(
              buttonVariants({
                variant: free ? "primary" : "outline",
                size: "md",
              }),
            )}
          >
            {free ? t("mine.upgrade") : t("mine.allPlans")}
          </Link>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-foreground text-lg font-bold">
          {t("mine.history")}
        </h2>
        {history.orders.length === 0 ? (
          <p className="text-muted-foreground mt-2 text-sm">
            {t("mine.noHistory")}
          </p>
        ) : (
          <ul className="divide-border border-border bg-card mt-3 divide-y rounded-2xl border px-4">
            {history.orders.map((o) => (
              <li key={o.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-foreground truncate text-sm font-medium">
                    {planName(o.planCode)}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {formatDate(o.paidAt ?? o.createdAt)} ·{" "}
                    {t(`mine.status.${o.status}`)}
                    {o.promoCode
                      ? ` · ${t("mine.promoUsed", { code: o.promoCode })}`
                      : ""}
                  </p>
                </div>
                <span className="text-foreground shrink-0 text-sm font-semibold tabular-nums">
                  {formatUzs(o.amountUzs, locale)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {history.periods.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-foreground text-lg font-bold">
            {t("mine.periods")}
          </h2>
          <ul className="divide-border border-border bg-card mt-3 divide-y rounded-2xl border px-4">
            {history.periods.map((p) => {
              const state = subscriptionState(p, now);
              return (
                <li key={p.id} className="flex items-center gap-3 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="text-foreground font-medium">
                      {planName(p.planCode)}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {formatDate(p.startsAt)} — {formatDate(p.endsAt)} ·{" "}
                      {t(
                        `mine.source.${p.source in SOURCES ? p.source : "gateway"}`,
                      )}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 text-xs font-semibold",
                      state === "running"
                        ? "text-primary-ink"
                        : "text-muted-foreground",
                    )}
                  >
                    {state === "running" || state === "queued" ? "●" : "○"}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </Container>
  );
}

const SOURCES = { gateway: 1, wallet: 1, admin: 1, trial: 1 } as const;
