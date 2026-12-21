import { HiringInbox } from "@/components/hiring/insights";
import { CheckCircle2, FileText } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { WithdrawApplicationButton } from "@/components/account/withdraw-application-button";
import { buttonVariants } from "@/components/ui/button";
import { Celebrate } from "@/components/ui/celebrate";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/states";
import { screeningNeedsCandidate } from "@/lib/ai-screening";
import { getCurrentUser } from "@/lib/auth/user";
import { getMyScreenings } from "@/lib/data/ai-screening";
import { getMyApplications } from "@/lib/data/applications";
import { formatDate } from "@/lib/format";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "applications" });
  return { title: t("title"), robots: { index: false } };
}

// Per-user page (reads the session inside getMyApplications, whose catch
// swallows the cookies() dynamic signal). Without this Next.js statically
// bakes the guest render — a permanently empty list for signed-in users.
export const dynamic = "force-dynamic";

// Tailwind classes per status (amber/green/red/etc.).
const STATUS_CLASS: Record<string, string> = {
  submitted: "bg-muted text-muted-foreground",
  viewed: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
  shortlisted: "bg-accent text-accent-foreground",
  interview:
    "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  offer:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  rejected: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
  hired:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  // 0059 added this status but the web knew nothing about it, so an
  // application withdrawn on mobile rendered the raw word "withdrawn" in
  // "submitted" grey.
  withdrawn: "bg-muted text-muted-foreground line-through",
};

/** Statuses past which withdrawing is pointless or impossible. */
const FINAL_STATUSES = new Set(["withdrawn", "rejected", "hired"]);

export default async function MyApplicationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ applied?: string; confirmation?: string }>;
}) {
  const { locale } = await params;
  const { applied, confirmation } = await searchParams;
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/${locale}/sign-in?next=/${locale}/account/applications`);
  }

  const t = await getTranslations("applications");
  // An application may carry an AI screening (0121) whose next step is the
  // candidate's; the list says so instead of leaving it to a notification.
  const [apps, screenings] = await Promise.all([
    getMyApplications(),
    getMyScreenings(),
  ]);
  // The full apply form (apply.ts:applyToJob) redirects here with ?applied=1 —
  // the seeker just typed a cover letter / answered screening questions and
  // deserves a clear "it worked", not a silent landing on a generic list.
  const justApplied = applied === "1" && apps.length > 0;

  return (
    <Container className="max-w-2xl py-12">
      <h1 className="text-foreground mb-6 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {t("title")}
      </h1>

      {justApplied ? (
        <div className="border-primary/40 bg-accent text-accent-foreground success-pop mb-6 flex items-center gap-2 rounded-xl border p-4 text-sm font-medium">
          <Celebrate kind="application" id={confirmation} />
          <CheckCircle2 className="text-primary-ink size-5 shrink-0" />
          {t("appliedBanner")}
        </div>
      ) : null}

      <HiringInbox employer={false} />
      {apps.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title={t("empty")}
          description={t("emptyHint")}
          action={
            <Link
              href="/jobs"
              className={cn(buttonVariants({ variant: "ink", size: "sm" }))}
            >
              {t("browseJobs")}
            </Link>
          }
        />
      ) : (
        <ul className="space-y-3">
          {apps.map((a) => {
            // A closed (or otherwise gone) job still gets a card — this is
            // exactly the record an applicant hired for a now-filled position
            // needs to keep — but it isn't a live listing, so no /jobs/ link.
            const isOpen = a.jobStatus === "open";
            const cardClass =
              "border-border bg-card flex items-center justify-between gap-3 rounded-xl border p-4 transition-colors";
            const content = (
              <>
                <div className="min-w-0">
                  <p className="text-foreground truncate font-semibold">
                    {a.jobTitle}
                  </p>
                  <p className="text-muted-foreground truncate text-sm">
                    {a.companyName}
                    {a.appliedAt ? ` · ${formatDate(a.appliedAt)}` : ""}
                    {!isOpen ? ` · ${t("positionClosed")}` : ""}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    STATUS_CLASS[a.status] ?? STATUS_CLASS.submitted
                  }`}
                >
                  {t.has(`status.${a.status}`)
                    ? t(`status.${a.status}`)
                    : a.status}
                </span>
              </>
            );
            const canWithdraw = !FINAL_STATUSES.has(a.status);
            const needsScreening =
              canWithdraw && screeningNeedsCandidate(screenings.get(a.id));
            return (
              <li key={a.id}>
                {isOpen ? (
                  <Link
                    href={`/jobs/${a.jobId}`}
                    className={cn(cardClass, "hover:border-foreground/25")}
                  >
                    {content}
                  </Link>
                ) : (
                  <div className={cardClass}>{content}</div>
                )}
                {needsScreening ? (
                  <Link
                    href={`/account/applications/${a.id}/screening`}
                    className="border-primary/40 bg-accent text-accent-foreground hover:border-primary mt-1.5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm transition-colors"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold">
                        {t("screeningCta")}
                      </span>
                      <span className="block text-pretty opacity-80">
                        {t("screeningCtaHint")}
                      </span>
                    </span>
                    <span aria-hidden>→</span>
                  </Link>
                ) : null}
                {/* Outside the card: the card is a link to the vacancy, and a
                    button nested in an anchor is neither valid nor clickable
                    the way a user expects. */}
                {canWithdraw ? (
                  <div className="mt-1 flex justify-end pr-1">
                    <WithdrawApplicationButton applicationId={a.id} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {/* What each status means, in the order an application moves —
          collapsed, since it is a reference rather than a step. */}
      {apps.length > 0 ? (
        <details className="border-border bg-card mt-6 rounded-2xl border p-4">
          <summary className="text-foreground -my-2.5 cursor-pointer py-2.5 text-sm font-semibold select-none">
            {t("statusLegendTitle")}
          </summary>
          <ul className="mt-3 space-y-3">
            {Object.keys(STATUS_CLASS).map((s) => (
              <li key={s} className="flex items-start gap-3 text-sm">
                <span className="w-32 shrink-0">
                  <span
                    className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_CLASS[s]}`}
                  >
                    {t(`status.${s}`)}
                  </span>
                </span>
                <span className="text-muted-foreground text-pretty">
                  {t(`statusHelp.${s}`)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Container>
  );
}
