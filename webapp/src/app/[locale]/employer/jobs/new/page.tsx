import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PostJobForm } from "@/components/employer/post-job-form";
import { Container } from "@/components/ui/container";
import { getCategories } from "@/lib/data/categories";
import { getEmployerStats, getMyCompany } from "@/lib/data/employer";
import { isListingPaymentRequired } from "@/lib/data/settings";
import { decodeJobInvite, INVITE_PARAM } from "@/lib/job-invite";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "employer" });
  return { title: t("postJob"), robots: { index: false } };
}

// Auth-dependent (prefills companyId for a signed-in employer) — render per
// request rather than prerendering a shared, sessionless page: without this,
// Next.js would statically build the page once with no user, permanently
// baking in companyId=null for every visitor, including real employers.
export const dynamic = "force-dynamic";

// Guest-first: a visitor (or a signed-in employer without a company yet) can
// fill this out freely. getMyCompany() is null-safe for both. Publishing asks
// for whatever's missing (auth and/or a company) at that point — see
// PostJobForm and createJob.
export default async function PostJobPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  // A vacancy invite link (admin → "Vakansiya havolasi") carries a
  // pre-filled draft; decodeJobInvite drops anything it cannot vouch for.
  const draftParam = (await searchParams)[INVITE_PARAM];
  const invite = decodeJobInvite(
    typeof draftParam === "string" ? draftParam : null,
  );

  const company = await getMyCompany();
  const t = await getTranslations("employer");
  const [categories, stats, paymentRequired] = await Promise.all([
    getCategories(),
    company
      ? getEmployerStats(company.id)
      : Promise.resolve({
          totalJobs: 0,
          openJobs: 0,
          totalApplicants: 0,
          hasPublishedBefore: false,
        }),
    isListingPaymentRequired(),
  ]);

  return (
    <Container className="py-10">
      {/* Same column as the form below, so the title sits over it. */}
      <h1 className="text-foreground mx-auto mb-6 max-w-2xl text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {t("postJob")}
      </h1>
      <PostJobForm
        companyId={company?.id ?? null}
        companyName={company?.name ?? null}
        categories={categories}
        paymentDue={paymentRequired && stats.hasPublishedBefore}
        invite={invite}
      />
    </Container>
  );
}
