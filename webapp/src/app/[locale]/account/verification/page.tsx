import type { Metadata } from "next";
import { BadgeCheck, Clock, ShieldAlert, Zap } from "lucide-react";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { VerificationRequestButton } from "@/components/seeker/verification-request";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { getCurrentUser } from "@/lib/auth/user";
import { getMyRole } from "@/lib/data/employer";
import { getMyVerification } from "@/lib/data/seeker-plus";
import { formatDate } from "@/lib/format";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale,
    namespace: "seekerPlus.verification",
  });
  return { title: t("title"), robots: { index: false } };
}

// Auth-gated, per-user page (see account/page.tsx for why).
export const dynamic = "force-dynamic";

/**
 * The "Tekshirilgan" mark (0119): a seeker asks, the team checks the documents
 * and decides in admin. A plan with `fast_verification` puts the request at
 * the head of the queue; the database sets that, not this page.
 */
export default async function VerificationPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await getCurrentUser();
  if (!user)
    redirect(`/${locale}/sign-in?next=/${locale}/account/verification`);
  if ((await getMyRole()) === "employer") redirect(`/${locale}/account`);

  const t = await getTranslations("seekerPlus.verification");
  const v = await getMyVerification();

  return (
    <Container className="max-w-2xl py-10">
      <h1 className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {t("title")}
      </h1>
      <p className="text-muted-foreground mt-1 mb-6 text-sm">{t("subtitle")}</p>

      <div className="border-border bg-card rounded-2xl border p-5">
        {v.status === "approved" ? (
          <div className="flex items-start gap-3">
            <BadgeCheck
              className="text-primary-ink size-6 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="text-foreground font-semibold">
                {t("approvedTitle")}
              </p>
              <p className="text-muted-foreground mt-1 text-sm">
                {t("approvedBody")}
              </p>
            </div>
          </div>
        ) : v.status === "pending" ? (
          <div className="flex items-start gap-3">
            <Clock
              className="text-muted-foreground size-6 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="text-foreground font-semibold">
                {t("pendingTitle")}
              </p>
              <p className="text-muted-foreground mt-1 text-sm">
                {v.createdAt
                  ? t("pendingBody", { date: formatDate(v.createdAt) })
                  : t("pendingBodyNoDate")}
              </p>
              {v.priority ? (
                <p className="text-foreground mt-2 inline-flex items-center gap-1.5 text-sm font-medium">
                  <Zap className="text-primary-ink size-4" aria-hidden="true" />
                  {t("priority")}
                </p>
              ) : null}
            </div>
          </div>
        ) : (
          <div>
            {v.status === "rejected" ? (
              <div className="mb-4 flex items-start gap-3">
                <ShieldAlert
                  className="text-destructive size-6 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-foreground font-semibold">
                    {t("rejectedTitle")}
                  </p>
                  <p className="text-muted-foreground mt-1 text-sm">
                    {v.note ?? t("rejectedBody")}
                  </p>
                </div>
              </div>
            ) : null}
            <p className="text-foreground font-semibold">{t("howTitle")}</p>
            <ol className="text-muted-foreground mt-2 list-decimal space-y-1 pl-5 text-sm">
              <li>{t("how1")}</li>
              <li>{t("how2")}</li>
              <li>{t("how3")}</li>
            </ol>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <VerificationRequestButton
                locale={locale}
                again={v.status === "rejected"}
              />
              <Link
                href="/account/profile"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                )}
              >
                {t("editProfile")}
              </Link>
            </div>
            <p className="text-muted-foreground mt-3 text-xs">
              {t("fastHint")}
            </p>
          </div>
        )}
      </div>
    </Container>
  );
}
