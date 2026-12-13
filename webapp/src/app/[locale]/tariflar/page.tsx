import type { Metadata } from "next";
import { CreditCard, Hourglass, ShieldCheck } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PlanCard, formatUzs } from "@/components/tariffs/plan-card";
import { Container } from "@/components/ui/container";
import { Link } from "@/i18n/navigation";
import { getMyRole } from "@/lib/data/employer";
import {
  getMySubscription,
  getPlans,
  getSubscriptionSettings,
} from "@/lib/data/subscriptions";
import { localeAlternates, socialMetadata } from "@/lib/seo";
import { audienceOfRole, plansFor, type Audience } from "@/lib/subscriptions";
import { cn } from "@/lib/utils";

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
    // Until the switch is on the page is a preview: keep it out of search.
    ...(enabled ? {} : { robots: { index: false } }),
  };
}

// The visitor's role picks the default side and marks their current plan, so
// the page reads the session: render per request.
export const dynamic = "force-dynamic";

/**
 * The public price list (0109 / 0113). A guest reads it before signing in;
 * the side switch is a plain link (`?for=employer`) so each side has its own
 * URL. Nothing here is sold while subscriptions are switched off: the cards
 * say "coming soon" and the page is not indexed.
 */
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

  const [plans, settings, role, mine] = await Promise.all([
    getPlans(),
    getSubscriptionSettings(),
    getMyRole(),
    getMySubscription(),
  ]);
  const audience: Audience =
    sp.for === "employer" || sp.for === "seeker"
      ? sp.for
      : audienceOfRole(role);
  const list = plansFor(plans, audience);
  const enabled = settings.enabled;
  const vars = {
    salary: formatUzs(settings.premiumSalaryUzs, locale),
    hours: settings.earlyAccessHours,
  };
  const durationDays = list.find((p) => p.rank > 0)?.durationDays ?? 30;

  const tab = (a: Audience, label: string) => (
    <Link
      href={`/tariflar?for=${a}`}
      aria-current={a === audience ? "page" : undefined}
      className={cn(
        "rounded-full px-5 py-2.5 text-sm font-semibold transition-colors",
        a === audience
          ? "bg-foreground text-background"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );

  return (
    <Container className="py-10 sm:py-14">
      <header className="max-w-3xl">
        <h1 className="text-foreground text-[clamp(2rem,4.4vw,3.5rem)] leading-[1.04] font-light tracking-[-0.045em]">
          {t("heroTitle")}
        </h1>
        <p className="text-muted-foreground mt-4 text-lg">
          {audience === "employer" ? t("heroEmployer") : t("heroSeeker")}
        </p>
      </header>

      <nav
        className="bg-card border-border mt-8 inline-flex rounded-full border p-1"
        aria-label={t("title")}
      >
        {tab("seeker", t("forSeekers"))}
        {tab("employer", t("forEmployers"))}
      </nav>

      {!enabled ? (
        <p className="border-border bg-muted text-foreground mt-6 rounded-2xl border px-4 py-3 text-sm">
          {t("disabled")}
        </p>
      ) : null}

      <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {list.map((plan, i) => (
          <PlanCard
            key={plan.code}
            plan={plan}
            lower={i > 0 ? list[i - 1] : null}
            locale={locale}
            popular={plan.rank === 1}
            current={
              mine !== null &&
              mine.audience === audience &&
              (mine.planCode === plan.code || (!enabled && plan.rank === 0))
            }
            enabled={enabled}
            vars={vars}
          />
        ))}
      </div>

      <section className="mt-14 grid gap-4 md:grid-cols-3">
        <div className="bg-card border-border rounded-[28px] border p-6">
          <ShieldCheck aria-hidden="true" className="text-primary-ink size-6" />
          <h2 className="text-foreground mt-3 text-lg font-bold">
            {t("payTitle")}
          </h2>
          <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
            {t("payOfficial")}
          </p>
          {audience === "employer" ? (
            <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
              {t("payWallet")}
            </p>
          ) : null}
        </div>
        <div className="bg-card border-border rounded-[28px] border p-6">
          <CreditCard aria-hidden="true" className="text-primary-ink size-6" />
          <h2 className="text-foreground mt-3 text-lg font-bold">
            {t("faq.q2")}
          </h2>
          <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
            {t("noAutoRenew", { days: durationDays })}
          </p>
        </div>
        <div className="bg-card border-border rounded-[28px] border p-6">
          <Hourglass aria-hidden="true" className="text-primary-ink size-6" />
          <h2 className="text-foreground mt-3 text-lg font-bold">
            {t("eaTitle")}
          </h2>
          <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
            {t("eaBody", vars)}
          </p>
        </div>
      </section>

      <section className="mt-14 max-w-3xl">
        <h2 className="text-foreground text-2xl font-light tracking-[-0.04em]">
          {t("faqTitle")}
        </h2>
        <dl className="divide-border mt-4 divide-y">
          {(["1", "2", "3", "4"] as const).map((n) => (
            <div key={n} className="py-4">
              <dt className="text-foreground font-semibold">
                {t(`faq.q${n}`)}
              </dt>
              <dd className="text-muted-foreground mt-1 text-sm leading-relaxed">
                {t(`faq.a${n}`)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </Container>
  );
}
