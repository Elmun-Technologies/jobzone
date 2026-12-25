import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { CompanyOnboarding } from "@/components/employer/company-onboarding";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { Link } from "@/i18n/navigation";
import {
  findClaimCompanies,
  validId,
  type MyClaim,
} from "@/lib/data/company-claims";
import { createClient } from "@/lib/supabase/server";
import { getMyCompany } from "@/lib/data/employer";
import { getCurrentUser } from "@/lib/auth/user";
import { safeNext } from "@/lib/auth/safe-next";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "companyClaim" });
  return { title: t("title"), robots: { index: false } };
}

export default async function EmployerOnboardingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const next =
    safeNext(typeof sp.next === "string" ? sp.next : null, "") || undefined;
  const claimId = validId(sp.claim) ? sp.claim : undefined;

  // Auth-only gate (no role check): creating a company is how a signed-in
  // seeker *becomes* an employer — createCompany flips profiles.role to match.
  const user = await getCurrentUser();
  if (!user) {
    const query = new URLSearchParams();
    if (claimId) query.set("claim", claimId);
    if (next) query.set("next", next);
    const back = `/${locale}/employer/onboarding${query.size ? `?${query}` : ""}`;
    redirect(`/${locale}/sign-in?next=${encodeURIComponent(back)}`);
  }

  const company = await getMyCompany();
  if (company) {
    // Somebody who came to take a profile over must be told why they cannot,
    // not dropped on their own dashboard.
    if (!claimId) redirect(safeNext(next, `/${locale}/employer`));
    const tc = await getTranslations("companyClaim");
    return (
      <Container className="max-w-xl py-12">
        <h1 className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em] text-balance">
          {tc("haveCompany", { company: company.name })}
        </h1>
        <p className="text-muted-foreground mt-3 text-pretty">
          {tc("haveCompanyHint")}
        </p>
        <Link
          href="/employer"
          className={cn(buttonVariants({ variant: "ink", size: "md" }), "mt-6")}
        >
          {tc("toCabinet")}
        </Link>
      </Container>
    );
  }

  const supabase = await createClient();
  const [history, candidates, t] = await Promise.all([
    supabase.rpc("my_company_claims"),
    claimId ? findClaimCompanies(supabase, { id: claimId }) : [],
    getTranslations("companyClaim"),
  ]);
  const claims: MyClaim[] = history.data ?? [];
  const latest =
    claims.find((claim) => claim.status === "pending") ?? claims[0];

  return (
    <Container className="max-w-xl py-12">
      <h1 className="text-foreground mb-1 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {t("title")}
      </h1>
      <CompanyOnboarding
        key={`${user.id}:${claimId ?? ""}:${latest?.id ?? ""}:${latest?.status ?? ""}`}
        next={next}
        claim={latest}
        initial={candidates?.[0]}
        unavailable={sp.claim !== undefined && !candidates?.length}
        loadFailed={Boolean(history.error) || candidates === null}
      />
    </Container>
  );
}
