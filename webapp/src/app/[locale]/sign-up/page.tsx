import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";

import { AuthMethods } from "@/components/auth/auth-methods";
import { getAuthProviders } from "@/lib/auth-providers";
import { Link } from "@/i18n/navigation";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth" });
  return { title: t("createAccount"), robots: { index: false } };
}

export default async function SignUpPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const role = typeof sp.role === "string" ? sp.role : undefined;
  const t = await getTranslations("auth");
  const providers = await getAuthProviders();

  const employer = role === "employer";

  // Carry next/role across to sign-in for the reverse switch (e.g. a guest
  // who already has an account clicks "create account" by mistake).
  const signInQuery = new URLSearchParams();
  if (next) signInQuery.set("next", next);
  if (role) signInQuery.set("role", role);
  const signInHref = signInQuery.size
    ? `/sign-in?${signInQuery.toString()}`
    : "/sign-in";

  return (
    <AuthShell>
      <h1 className="text-foreground mb-2 text-[clamp(2rem,3.4vw,2.75rem)] leading-[1.04] font-light tracking-[-0.04em]">
        {t("createAccount")}
      </h1>
      <p className="text-muted-foreground mb-6 text-sm">
        {employer ? t("businessAccount") : t("signUpSubtitle")}
      </p>

      <AuthMethods
        mode="signUp"
        next={next}
        initialRole={role}
        providers={providers}
      />

      <p className="text-muted-foreground mt-6 text-center text-sm">
        {t("haveAccount")}{" "}
        <Link
          href={signInHref}
          className="text-primary-ink font-semibold hover:underline"
        >
          {t("signIn")}
        </Link>
      </p>

      {/* Most people here look for work, so that is the account they get;
          hiring is the second, quieter choice. */}
      <p className="border-border text-muted-foreground mt-6 border-t pt-4 text-center text-sm">
        {employer ? t("seekerAsk") : t("businessAsk")}{" "}
        <Link
          href={employer ? "/sign-up" : "/sign-up?role=employer"}
          className="text-foreground inline-block py-2 font-semibold hover:underline"
        >
          {employer ? t("seekerOpen") : t("businessOpen")}
        </Link>
      </p>
    </AuthShell>
  );
}
