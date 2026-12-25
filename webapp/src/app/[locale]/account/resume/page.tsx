import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PrintButton } from "@/components/resume/print-button";
import { ResumeSheet } from "@/components/resume/resume-sheet";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { Link } from "@/i18n/navigation";
import { getCurrentUser } from "@/lib/auth/user";
import { getMyResume } from "@/lib/data/resume";
import { resumeTips } from "@/lib/resume-agent";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "resume.sheet" });
  return { title: t("title"), robots: { index: false } };
}

// Auth-gated, per-user page (see account/profile for why this is needed).
export const dynamic = "force-dynamic";

export default async function MyResumePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (!user)
    redirect(
      `/${locale}/sign-in?next=${encodeURIComponent(`/${locale}/account/resume`)}`,
    );
  const draft = await getMyResume();
  if (!draft.resumeExists) redirect(`/${locale}/resumes/new`);

  const t = await getTranslations("resume.sheet");
  const saved = (await searchParams).saved === "1";
  const tips = resumeTips(draft).slice(0, 4);

  return (
    <Container className="max-w-3xl py-10 print:max-w-none print:p-0">
      <div data-no-print className="mb-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1
            className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]"
            role={saved ? "status" : undefined}
          >
            {saved ? t("saved") : t("title")}
          </h1>
          <div className="flex flex-wrap gap-2">
            <PrintButton label={t("print")} />
            <Link
              href="/resumes/new"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {t("edit")}
            </Link>
            <Link
              href="/account/recommended"
              className={buttonVariants({
                variant: saved ? "ink" : "outline",
                size: "sm",
              })}
            >
              {t("jobs")}
            </Link>
          </div>
        </div>
        <p className="text-muted-foreground text-xs">{t("printHelp")}</p>
        {tips.length > 0 ? (
          <section className="border-border bg-card rounded-2xl border p-5">
            <h2 className="text-foreground font-semibold">{t("tipsTitle")}</h2>
            <p className="text-muted-foreground mt-0.5 text-sm">
              {t("tipsHelp")}
            </p>
            <ul className="text-foreground mt-3 list-disc space-y-1.5 pl-5 text-sm">
              {tips.map((tip) => (
                <li key={tip} className="text-pretty">
                  {t(`tips.${tip}`)}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      <ResumeSheet draft={draft} print />
    </Container>
  );
}
