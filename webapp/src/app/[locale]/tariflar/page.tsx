import { PlanHint } from "@/components/hiring/plan-hint";
import type { Metadata } from "next";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { formatUzs } from "@/components/tariffs/plan-card";
import { PlanComparison } from "@/components/tariffs/plan-comparison";
import { TariffShowcase } from "@/components/tariffs/tariff-showcase";
import { Container } from "@/components/ui/container";
import { getCurrentUser } from "@/lib/auth/user";
import { getMyRole } from "@/lib/data/employer";
import { getPlanOffers } from "@/lib/data/plan-offers";
import {
  getMySubscription,
  getPlans,
  getSubscriptionSettings,
} from "@/lib/data/subscriptions";
import { localeAlternates, socialMetadata } from "@/lib/seo";
import { audienceOfRole, plansFor } from "@/lib/subscriptions";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tariffs" });
  const { enabled } = await getSubscriptionSettings();
  return {
    title: t("title"),
    description: t("metaDescription"),
    alternates: localeAlternates(locale, "tariflar"),
    ...socialMetadata(locale, "tariflar", t("title"), t("metaDescription")),
    ...(enabled ? {} : { robots: { index: false } }),
  };
}

// Both redemption eligibility and the upgrade path depend on the visitor.
export const dynamic = "force-dynamic";

export default async function TariffsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ for?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const t = await getTranslations("tariffs");
  const [plans, settings, role, mine, user, offers] = await Promise.all([
    getPlans(),
    getSubscriptionSettings(),
    getMyRole(),
    getMySubscription(),
    getCurrentUser(),
    getPlanOffers(),
  ]);
  const account = mine?.audience ?? audienceOfRole(role);
  const audience =
    sp.for === "employer" || sp.for === "seeker" ? sp.for : account;
  const list = plansFor(plans, audience);
  const vars = {
    salary: formatUzs(settings.premiumSalaryUzs, locale),
    hours: settings.earlyAccessHours,
  };
  const questions = [
    [t("live.question"), t("live.onePeriod")],
    [t("faq.q2"), t("live.renewInfo")],
    [t("faq.q3"), t("live.switchInfo")],
    [t("faq.q4"), t("live.promoInfo")],
  ];
  if (
    audience === "seeker" &&
    vars.hours &&
    settings.enabled &&
    list.some((p) => p.entitlements.early_access)
  )
    questions.unshift([t("eaTitle"), t("eaBody", vars)]);

  return (
    <Container className="pt-5 pb-16 sm:pt-7">
      {user && settings.enabled && account === audience && (
        <PlanHint
          plans={list}
          locale={locale}
          current={mine?.planCode ?? null}
        />
      )}
      <TariffShowcase
        key={audience}
        audience={audience}
        plans={list}
        account={user ? account : null}
        current={
          settings.enabled && mine?.audience === audience ? mine.planCode : null
        }
        canTrial={
          !user || Boolean(mine?.trialAvailable && mine.audience === audience)
        }
        offers={
          settings.enabled
            ? offers.filter((o) =>
                list.some(
                  (p) => p.code === o.planCode && p.priceUzs === o.listPrice,
                ),
              )
            : []
        }
        enabled={settings.enabled}
        vars={vars}
        initialTime={new Date().getTime()}
      />
      {list.length > 1 && (
        <div className="mt-10">
          <PlanComparison plans={list} vars={vars} />
        </div>
      )}
      {list.length > 0 && settings.enabled ? (
        <section className="mt-14 grid items-start gap-6 md:grid-cols-[.8fr_1.4fr] md:gap-16">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">
              {t("faqTitle")}
            </h2>
            <p className="text-muted-foreground mt-4 flex items-center gap-2 text-sm">
              <ShieldCheck aria-hidden className="text-primary-ink size-5" />
              {t("live.noRenew")}
            </p>
          </div>
          <div className="divide-border border-border divide-y border-y">
            {questions.map(([q, a]) => (
              <details key={q} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 font-semibold [&::-webkit-details-marker]:hidden">
                  {q}
                  <ChevronDown
                    className="size-4 shrink-0 group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <p className="text-muted-foreground pb-5 text-sm leading-relaxed">
                  {a}
                </p>
              </details>
            ))}
          </div>
        </section>
      ) : null}
    </Container>
  );
}
