import type { Metadata } from "next";
import { Building2, Eye, Lock } from "lucide-react";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/states";
import { getCurrentUser } from "@/lib/auth/user";
import { getMyRole } from "@/lib/data/employer";
import {
  getMyResumeViewCount,
  getMyResumeViews,
} from "@/lib/data/resume-views";
import { formatDate } from "@/lib/format";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "resumeViews" });
  return { title: t("title"), robots: { index: false } };
}

// Auth-gated, per-user page (see account/page.tsx for why).
export const dynamic = "force-dynamic";

/**
 * "Who viewed my résumé" (0115). Every seeker sees how many companies opened
 * their résumé in 30 days; the names are on a plan with `resume_views`
 * (everyone while subscriptions are off).
 */
export default async function ResumeViewsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await getCurrentUser();
  if (!user)
    redirect(`/${locale}/sign-in?next=/${locale}/account/resume-views`);
  if ((await getMyRole()) === "employer") redirect(`/${locale}/account`);

  const t = await getTranslations("resumeViews");
  const [count, viewers] = await Promise.all([
    getMyResumeViewCount(),
    getMyResumeViews(),
  ]);

  return (
    <Container className="max-w-2xl py-10">
      <h1 className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {t("title")}
      </h1>
      <p className="text-muted-foreground mt-1 mb-6 text-sm">{t("subtitle")}</p>

      <div className="border-border bg-card mb-6 flex items-center gap-4 rounded-2xl border p-5">
        <span className="bg-muted text-primary-ink flex size-12 shrink-0 items-center justify-center rounded-full">
          <Eye className="size-5" aria-hidden="true" />
        </span>
        <div>
          <p className="text-foreground text-2xl font-semibold tabular-nums">
            {count}
          </p>
          <p className="text-muted-foreground text-sm">
            {t("count", { count })}
          </p>
        </div>
      </div>

      {viewers === null ? (
        <div className="border-border rounded-2xl border border-dashed p-6 text-center">
          <Lock
            className="text-muted-foreground mx-auto size-6"
            aria-hidden="true"
          />
          <p className="text-foreground mt-3 font-semibold">
            {count > 0 ? t("lockedTitle", { count }) : t("lockedTitleNone")}
          </p>
          <p className="text-muted-foreground mt-1 text-sm">
            {t("lockedBody")}
          </p>
          <Link
            href="/tariflar"
            className={cn(buttonVariants({ size: "sm" }), "mt-4")}
          >
            {t("lockedCta")}
          </Link>
        </div>
      ) : viewers.length === 0 ? (
        <EmptyState
          icon={<Eye />}
          title={t("emptyTitle")}
          description={t("emptyBody")}
        />
      ) : (
        <ul className="border-border divide-border bg-card divide-y rounded-2xl border">
          {viewers.map((v) => (
            <li key={v.companyId} className="flex items-center gap-3 p-4">
              {v.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={v.logoUrl}
                  alt=""
                  width={40}
                  height={40}
                  className="size-10 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <span className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
                  <Building2 className="size-4" aria-hidden="true" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <Link
                  href={`/companies/${v.companyId}`}
                  className="text-foreground block truncate font-medium hover:underline"
                >
                  {v.companyName}
                </Link>
                <span className="text-muted-foreground block text-sm">
                  {t("viewedOn", { date: formatDate(v.viewedAt) })}
                  {v.views > 1 ? ` · ${t("times", { count: v.views })}` : ""}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}
