import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PaidStatusPoller } from "@/components/employer/paid-status";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { LISTING_TIERS } from "@/lib/listing-tiers";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

// Auth-dependent + reflects live payment state — never prerender.
export const dynamic = "force-dynamic";

const ORDER_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ReturnParams = {
  order?: string | string[];
  tier?: string | string[];
};

function paymentReference({ order, tier }: ReturnParams) {
  if (order === undefined && tier === undefined) return "legacy";
  if (
    typeof order !== "string" ||
    !ORDER_ID.test(order) ||
    typeof tier !== "string" ||
    !LISTING_TIERS.some(({ code }) => tier === `tier_${code}`)
  )
    return "invalid";
  return { order, tier };
}

/**
 * Payment-return page (the gateway `return_url`). The provider callback flips
 * the order to paid out of band, which publishes an unscheduled draft — or
 * keeps a future-scheduled draft (`publish_at > now()`, 0076) queued with its
 * paid tier intact until its scheduled publish time.
 */
export default async function PaidPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<ReturnParams>;
}) {
  const { locale, id } = await params;
  const reference = paymentReference(await searchParams);
  setRequestLocale(locale);
  const t = await getTranslations("employer.paid");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    // A gateway can send the employer back in a browser with no session.
    if (typeof reference === "object") {
      const next = `/${locale}/employer/jobs/${encodeURIComponent(id)}/paid?${new URLSearchParams(reference)}`;
      redirect(`/${locale}/sign-in?next=${encodeURIComponent(next)}`);
    }
    redirect(`/${locale}/sign-in`);
  }

  const { data: job } = await supabase
    .from("jobs")
    .select("id, status, publish_at, companies!inner(owner_id)")
    .eq("id", id)
    .eq("companies.owner_id", user.id)
    .maybeSingle();
  if (!job) redirect(`/${locale}/employer/jobs`);

  const jobRow = job as { status: string; publish_at?: string | null };
  const scheduled = jobRow.status === "draft" && Boolean(jobRow.publish_at);
  let confirmed = false;
  let failure: "cancelled" | "unverified" | null = null;
  if (reference === "invalid") {
    failure = "unverified";
  } else if (reference === "legacy") {
    // Wallet purchases commit before redirecting. Older gateway links also
    // lack a reference. Preserve their original job-based confirmation.
    if (jobRow.status === "open") {
      confirmed = true;
    } else if (scheduled) {
      const { data: paidOrder, error } = await supabase
        .from("promotion_orders")
        .select("id")
        .eq("job_id", id)
        .eq("status", "paid")
        .limit(1)
        .maybeSingle();
      if (error) failure = "unverified";
      else confirmed = Boolean(paidOrder);
    }
  } else {
    // Use the authenticated client's RLS policy. An earlier paid order for
    // this same job cannot confirm a pending upgrade.
    const { data: order, error } = await supabase
      .from("promotion_orders")
      .select("status")
      .eq("job_id", id)
      .eq("id", reference.order)
      .eq("product_code", reference.tier)
      .maybeSingle();
    if (error || !order) failure = "unverified";
    else if (order.status === "paid") confirmed = true;
    else if (order.status === "cancelled" || order.status === "refunded")
      failure = "cancelled";
    else if (order.status !== "pending") failure = "unverified";
  }

  const published = confirmed && jobRow.status === "open";
  const scheduledPaid = confirmed && scheduled;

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
          {!failure && (
            <div
              className="border-primary/30 border-t-primary mx-auto size-10 animate-spin rounded-full border-4"
              aria-hidden
            />
          )}
          <h1 className="text-foreground mt-6 text-[clamp(1.5rem,3vw,2rem)] leading-[1.08] font-light tracking-[-0.045em]">
            {t(`${failure ?? "confirming"}Title`)}
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            {t(`${failure ?? "confirming"}Sub`)}
          </p>
          {!failure && <PaidStatusPoller />}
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
