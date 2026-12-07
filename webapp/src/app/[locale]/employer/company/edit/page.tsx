import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { CompanyForm } from "@/components/employer/company-form";
import { CompanyLogoUpload } from "@/components/employer/company-logo-upload";
import { Container } from "@/components/ui/container";
import { updateCompany } from "@/lib/actions/employer";
import { getMyCompany } from "@/lib/data/employer";
import { requireEmployer } from "@/lib/auth/require-employer";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "employer" });
  return { title: t("editCompany"), robots: { index: false } };
}

// Auth-gated, per-employer page (reads the session via requireEmployer). Render
// per request — getCurrentUser()'s try/catch swallows the cookies() dynamic
// signal, so without this Next.js would prerender one shared, logged-out copy.
export const dynamic = "force-dynamic";

export default async function EditCompanyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireEmployer(locale);

  const company = await getMyCompany();
  if (!company) redirect(`/${locale}/employer/onboarding`);

  const t = await getTranslations("employer");

  return (
    <Container className="max-w-xl py-12">
      <h1 className="text-foreground mb-6 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {t("editCompany")}
      </h1>
      <CompanyLogoUpload
        companyId={company.id}
        name={company.name}
        current={company.logoUrl || null}
      />
      <CompanyForm
        action={updateCompany}
        submitLabel={t("saveChanges")}
        initial={{
          id: company.id,
          name: company.name,
          about: company.about,
          industry: company.industry,
          website: company.website,
          headquarters: company.headquarters,
        }}
      />
    </Container>
  );
}
