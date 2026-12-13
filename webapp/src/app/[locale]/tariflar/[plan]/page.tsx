import type { Metadata } from "next";
import { ArrowLeft, Check } from "lucide-react";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { CheckoutForm } from "@/components/tariffs/checkout-form";
import { PlanMark, formatUzs } from "@/components/tariffs/plan-card";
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
    const role = await getMyRole();
    const audience = audienceOfRole(role);
    if (audience !== plan.audience) {
      right = notice(
        audience === "employer"
          ? t("checkout.wrongSeeker")
          : t("checkout.wrongEmployer"),
        { href: `/tariflar?for=${audience}`, label: t("checkout.seePlans") },
      );
    } else {
      const [mine, company] = await Promise.all([
        getMySubscription(),
        audience === "employer" ? getMyCompany() : Promise.resolve(null),
      ]);
      const wallet = company ? await getWallet(company.id) : null;
      right = (
        <CheckoutForm
          plan={plan.code}
          priceUzs={plan.priceUzs}
          trialDays={mine?.trialAvailable ? plan.trialDays : 0}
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
              <span className="text-foreground text-2xl font-bold tabular-nums">
                {formatUzs(plan.priceUzs, locale)}
              </span>
              <span className="text-muted-foreground text-sm">
                {" "}
                · {t("checkout.period", { days: plan.durationDays })}
              </span>
            </p>
          ) : null}
          <p className="text-muted-foreground mt-1 text-sm">
            {t(`tagline.${plan.code}`)}
          </p>
          <ul className="border-border mt-4 grid gap-2.5 border-t pt-4">
            {planFeatures(plan).map((f) => (
              <li key={f.key} className="flex gap-2.5 text-sm">
                <Check
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    f.live ? "text-primary-ink" : "text-muted-foreground",
                  )}
                />
                <span className="text-foreground">
                  {t(`features.${f.key}.title`, vars)}
                  {!f.live ? (
                    <span className="text-muted-foreground">
                      {" "}
                      · {t("soon")}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground border-border mt-4 border-t pt-4 text-xs leading-relaxed">
            {t("noAutoRenew", { days: plan.durationDays })}
          </p>
        </section>

        {right}
      </div>
    </Container>
  );
}
