import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PayForm } from "@/components/employer/pay-form";
import { Container } from "@/components/ui/container";
import { getWallet } from "@/lib/data/wallet";
import { createClient } from "@/lib/supabase/server";

// Auth-dependent + shows a draft only its owner can see.
export const dynamic = "force-dynamic";

/** Pick a tier + pay (Hamyon/Rahmat/Payme/Click) to publish a draft vacancy. */
export default async function PayPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("employer.pay");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/${locale}/sign-in`);

  const { data: job } = await supabase
    .from("jobs")
    .select("id, title, status, company_id, companies!inner(owner_id)")
    .eq("id", id)
    .eq("companies.owner_id", user.id)
    .maybeSingle();
  if (!job || job.status !== "draft") {
    redirect(`/${locale}/employer/jobs`);
  }

  const companyId = String((job as { company_id: unknown }).company_id ?? "");
  const wallet = companyId ? await getWallet(companyId) : { balanceUzs: 0 };

  return (
    <Container className="max-w-2xl py-10">
      <h1 className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">{t("title")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">
        {t("subtitle", { title: (job as { title: string }).title })}
      </p>
      <div className="mt-6">
        <PayForm jobId={id} walletBalanceUzs={wallet.balanceUzs} />
      </div>
    </Container>
  );
}
