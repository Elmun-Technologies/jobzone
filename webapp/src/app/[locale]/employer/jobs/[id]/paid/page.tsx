import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PaidStatusPoller } from "@/components/employer/paid-status";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

// Auth-dependent + reflects live payment state — never prerender.
export const dynamic = "force-dynamic";

/**
 * Payment-return page (the gateway `return_url`). The provider callback flips
 * the order to paid out of band, which publishes an unscheduled draft — or
 * keeps a future-scheduled draft (`publish_at > now()`, 0076) queued with its
 * paid tier intact until its scheduled publish time.
 */
export default async function PaidPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("employer.paid");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/${locale}/sign-in`);

  const { data: job } = await supabase
    .from("jobs")
    .select("id, status, publish_at, companies!inner(owner_id)")
    .eq("id", id)
    .eq("companies.owner_id", user.id)
    .maybeSingle();
  if (!job) redirect(`/${locale}/employer/jobs`);

  const jobRow = job as { status: string; publish_at?: string | null };
  const published = jobRow.status === "open";
  let scheduledPaid = false;

  if (!published && jobRow.status === "draft" && jobRow.publish_at) {
    const { data: paidOrder } = await supabase
      .from("promotion_orders")
      .select("id")
      .eq("job_id", id)
      .eq("status", "paid")
      .limit(1)
      .maybeSingle();
    scheduledPaid = Boolean(paidOrder);
  }

  return (
    <Container className="max-w-lg py-16 text-center">
      {published || scheduledPaid ? (
        <>
          <div className="text-5xl">🎉</div>
          <h1 className="text-foreground mt-4 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
            {scheduledPaid ? t("scheduledTitle") : t("publishedTitle")}
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            {scheduledPaid ? t("scheduledSub") : t("publishedSub")}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {published ? (
              <Link
                href={`/${locale}/jobs/${id}`}
                className={cn(buttonVariants({ variant: "ink", size: "lg" }))}
              >
                {t("viewListing")}
              </Link>
            ) : null}
            <Link
              href={`/${locale}/employer/jobs`}
              className={cn(
                buttonVariants({
                  variant: published ? "outline" : "primary",
                  size: "lg",
                }),
              )}
            >
              {t("myJobs")}
            </Link>
          </div>
        </>
      ) : (
        <>
          <div
            className="border-primary/30 border-t-primary mx-auto size-10 animate-spin rounded-full border-4"
            aria-hidden
          />
          <h1 className="text-foreground mt-6 text-[clamp(1.5rem,3vw,2rem)] leading-[1.08] font-light tracking-[-0.045em]">
            {t("confirmingTitle")}
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            {t("confirmingSub")}
          </p>
          <PaidStatusPoller />
          <div className="mt-6">
            <Link
              href={`/${locale}/employer/jobs`}
              className="text-muted-foreground hover:text-foreground text-sm underline"
            >
              {t("myJobs")}
            </Link>
          </div>
        </>
      )}
    </Container>
  );
}
