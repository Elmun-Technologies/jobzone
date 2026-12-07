import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { Link } from "@/i18n/navigation";

// Auth-adjacent form; noindex per the sign-in / sign-up policy.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth" });
  return { title: t("forgotTitle"), robots: { index: false } };
}

export default async function ForgotPasswordPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth");

  return (
    <AuthShell>
      <h1 className="text-foreground mb-2 text-[clamp(2rem,3.4vw,2.75rem)] leading-[1.04] font-light tracking-[-0.04em]">
        {t("forgotTitle")}
      </h1>
      <p className="text-muted-foreground mb-6 text-sm">
        {t("forgotSubtitle")}
      </p>
      <ForgotPasswordForm />
      <p className="text-muted-foreground mt-6 text-center text-sm">
        <Link
          href="/sign-in"
          className="text-primary-ink font-semibold hover:underline"
        >
          {t("backToSignIn")}
        </Link>
      </p>
    </AuthShell>
  );
}
