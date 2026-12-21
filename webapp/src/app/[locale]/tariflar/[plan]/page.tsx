import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { CheckoutForm } from "@/components/tariffs/checkout-form";
import {
  FeatureRow,
  PlanMark,
  formatUzs,
} from "@/components/tariffs/plan-card";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { Link } from "@/i18n/navigation";
import { getCurrentUser } from "@/lib/auth/user";
import { getMyCompany, getMyRole } from "@/lib/data/employer";
import {
  getMySubscription,
  getPlans,
  getSubscriptionSettings,
} from "@/lib/data/subscriptions";
import { getPlanOffers } from "@/lib/data/plan-offers";
import { getWallet } from "@/lib/data/wallet";
import { availableProviders } from "@/lib/payments/gateway";
import { audienceOfRole, planFeatures } from "@/lib/subscriptions";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tariffs" });
  return { title: t("checkout.title"), robots: { index: false } };
}

// Per visitor: who is paying, for which side, with which trial left.
export const dynamic = "force-dynamic";

/**
 * Checkout for one plan. Web is auth-last: a guest sees the plan and is asked
 * to sign in only here, and comes straight back (`?next=`). Payment goes to
 * Payme, Click or a Visa / Mastercard card; an employer may also pay from the
 * Hamyon.
 */
export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ locale: string; plan: string }>;
}) {
  const { locale, plan: code } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("tariffs");

  const [plans, settings, user] = await Promise.all([
    getPlans(),
    getSubscriptionSettings(),
    getCurrentUser(),
  ]);
  const plan = plans.find((p) => p.code === code);
  if (!plan) notFound();

  const back = (
    <Link
      href={`/tariflar?for=${plan.audience}`}
      className="text-muted-foreground hover:text-foreground inline-flex items-center gap-2 text-sm font-semibold"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      {t("checkout.otherPlan")}
    </Link>
  );

  const notice = (text: string, cta?: { href: string; label: string }) => (
    <div className="bg-card border-border rounded-[28px] border p-6">
      <p className="text-foreground">{text}</p>
      {cta ? (
        <Link
          href={cta.href}
          className={cn(buttonVariants({ variant: "ink", size: "lg" }), "mt-4")}
        >
          {cta.label}
        </Link>
      ) : null}
    </div>
  );

  let right: ReactNode;
  let timing: string | null = null;
  if (plan.rank === 0) {
    right = notice(t("checkout.freePlan"), {
      href: `/tariflar?for=${plan.audience}`,
      label: t("checkout.seePlans"),
    });
  } else if (!settings.enabled) {
    right = notice(t("errors.disabled"));
  } else if (!user) {
    right = (
      <div className="bg-card border-border rounded-[28px] border p-6">
        <h2 className="text-foreground text-xl font-bold">
          {t("checkout.signInTitle")}
        </h2>
        <p className="text-muted-foreground mt-2 text-sm">
          {t("checkout.signInBody")}
        </p>
        <Link
          href={`/sign-in?next=${encodeURIComponent(`/${locale}/tariflar/${plan.code}`)}`}
          className={cn(
            buttonVariants({ variant: "primary", size: "lg" }),
            "mt-4 w-full",
          )}
        >
          {t("checkout.signInCta")}
        </Link>
      </div>
    );
  } else {
    const [role, mine] = await Promise.all([getMyRole(), getMySubscription()]);
    const audience = mine?.audience ?? audienceOfRole(role);
    if (audience !== plan.audience) {
      right = notice(
        audience === "employer"
          ? t("checkout.wrongSeeker")
          : t("checkout.wrongEmployer"),
        { href: `/tariflar?for=${audience}`, label: t("checkout.seePlans") },
      );
    } else if (mine && !mine.enabled) {
      right = notice(t("errors.disabled"));
    } else {
      const [offers, company] = await Promise.all([
        getPlanOffers(),
        audience === "employer" ? getMyCompany() : Promise.resolve(null),
      ]);
      const wallet = company ? await getWallet(company.id) : null;
      const offer = offers.find(
        (o) => o.planCode === code && o.listPrice === plan.priceUzs,
      );
      // 0109 queues the new period behind all coverage at or above its rank.
      // A higher plan starts immediately and receives no prorated credit.
      if (mine && mine.rank > 0) {
        timing =
          plan.rank > mine.rank
            ? t("checkout.upgradeNow")
            : plan.rank < mine.rank
              ? t("checkout.downgradeLater")
              : t("checkout.extend");
      }
      right = (
        <CheckoutForm
          key={`${user.id}:${plan.code}:${plan.priceUzs}`}
          plan={plan.code}
          priceUzs={plan.priceUzs}
          offer={offer}
          trialDays={
            mine?.rank === 0 && mine.trialAvailable ? plan.trialDays : 0
          }
          providers={availableProviders()}
          walletBalanceUzs={wallet ? wallet.balanceUzs : null}
        />
      );
    }
  }

  const vars = {
    salary: formatUzs(settings.premiumSalaryUzs, locale),
    hours: settings.earlyAccessHours,
  };

  return (
    <Container className="max-w-5xl py-10">
      {back}
      <h1 className="text-foreground mt-4 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {t("checkout.title")}
      </h1>

      <div className="mt-6 grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section className="bg-card border-border rounded-[28px] border p-6">
          <p className="text-muted-foreground text-sm font-semibold">
            {t("checkout.chosen")}
          </p>
          <div className="mt-2 flex items-center gap-3">
            <PlanMark rank={plan.rank} />
            <h2 className="text-foreground text-3xl font-light tracking-[-0.045em]">
              {plan.name}
            </h2>
          </div>
          {plan.rank > 0 ? (
            <p className="mt-3">
              <span className="text-muted-foreground block text-sm">
                {t("checkout.listPrice")}
              </span>
              <span className="text-foreground text-2xl font-bold tabular-nums">
                {formatUzs(plan.priceUzs, locale)}
              </span>
              <span className="text-muted-foreground text-sm">
                {" "}
                · {t("checkout.period", { days: plan.durationDays })}
              </span>
            </p>
          ) : null}
          {t.has(`tagline.${plan.code}`) ? (
            <p className="text-muted-foreground mt-1 text-sm">
              {t(`tagline.${plan.code}`)}
            </p>
          ) : null}
          {timing && (
            <p className="bg-muted text-foreground mt-4 rounded-2xl p-4 text-sm leading-relaxed">
              {timing}
            </p>
          )}
          <ul className="border-border divide-border mt-4 divide-y border-t">
            {planFeatures(plan)
              .filter((f) => f.live)
              .map((feature) => (
                <FeatureRow key={feature.key} feature={feature} vars={vars} />
              ))}
          </ul>
          {plan.rank > 0 ? (
            <p className="text-muted-foreground border-border mt-4 border-t pt-4 text-xs leading-relaxed">
              {t("noAutoRenew", { days: plan.durationDays })}
            </p>
          ) : null}
        </section>

        {right}
      </div>
    </Container>
  );
}
