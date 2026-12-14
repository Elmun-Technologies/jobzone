import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ScreeningFlow } from "@/components/ai-screening/screening-flow";
import { Container } from "@/components/ui/container";
import { getCurrentUser } from "@/lib/auth/user";
import { getMyScreening } from "@/lib/data/ai-screening";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "aiScreening" });
  return { title: t("title"), robots: { index: false } };
}

// Per-user page: getCurrentUser() swallows the cookies() dynamic signal, so
// without this one visitor's screening would be baked for everyone.
export const dynamic = "force-dynamic";

export default async function ScreeningPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (!user) {
    redirect(
      `/${locale}/sign-in?next=/${locale}/account/applications/${encodeURIComponent(id)}/screening`,
    );
  }

  // Null for someone else's application as much as for one without a
  // screening: neither tells the visitor that the other exists.
  const screening = await getMyScreening(id);
  if (!screening) notFound();

  const t = await getTranslations("aiScreening");
  const subtitle = [screening.jobTitle, screening.companyName]
    .filter(Boolean)
    .join(" · ");

  return (
    <Container className="max-w-2xl py-10">
      <p className="text-muted-foreground text-sm">{t("title")}</p>
      <h1 className="text-foreground mb-6 text-[clamp(1.5rem,3vw,2.25rem)] leading-[1.1] font-light tracking-[-0.04em] text-balance">
        {subtitle || t("title")}
      </h1>
      {/* A new step is a new component: no state of the test survives into
          the interview. */}
      <ScreeningFlow
        key={screening.status}
        applicationId={id}
        screening={screening}
      />
    </Container>
  );
}
