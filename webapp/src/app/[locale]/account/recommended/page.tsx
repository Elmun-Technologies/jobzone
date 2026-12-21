import { Sparkles } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { LocalAreaPicker } from "@/components/geo/local-area-picker";
import { readLocalArea } from "@/lib/local-area-server";
import { JobCard } from "@/components/jobs/job-card";
import { BroadcastCard } from "@/components/seeker/broadcast-card";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/states";
import { getCurrentUser } from "@/lib/auth/user";
import { getBookmarkedJobIds } from "@/lib/data/bookmarks";
import { getRecommendedJobs } from "@/lib/data/jobs";
import { getBroadcastQuota } from "@/lib/data/seeker-plus";
import { broadcastsLeft } from "@/lib/seeker-plus";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "recommended" });
  return { title: t("title"), robots: { index: false } };
}

// Per-user (résumé-driven ranking); render per request.
export const dynamic = "force-dynamic";

export default async function RecommendedJobsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  // The résumé wizard sends `?saved=1` — see its finish handler.
  const sp = await searchParams;
  const justSaved = sp.saved === "1";

  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/sign-in`);

  const t = await getTranslations("recommended");
  const ta = await getTranslations("localArea");
  const area = await readLocalArea();
  const [jobs, savedIds, broadcast] = await Promise.all([
    getRecommendedJobs(area),
    getBookmarkedJobIds(),
    getBroadcastQuota(),
  ]);

  return (
    <Container className="max-w-2xl py-12">
      {/* Arriving from the wizard: confirm the résumé landed, say what it now
          does, and offer the way back to it. Without this the seeker finished
          four steps and was dropped on a jobs list that looks the same whether
          the save succeeded or failed. */}
      {justSaved ? (
        <div className="border-primary/40 bg-accent mb-5 rounded-xl border px-4 py-3">
          <p className="text-accent-foreground flex items-center gap-2 text-sm font-semibold">
            <span aria-hidden>🎉</span>
            {t("savedTitle")}
          </p>
          <p className="text-accent-foreground/80 mt-1 text-sm">
            {t("savedBody")}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/resumes/new"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              {t("savedEdit")}
            </Link>
            <Link
              href="/account"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              {t("savedAccount")}
            </Link>
          </div>
        </div>
      ) : null}

      <h1 className="text-foreground flex items-center gap-2 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        <Sparkles className="text-primary-ink size-6" />
        {t("title")}
      </h1>
      <p className="text-muted-foreground mt-1 mb-6 text-sm">{t("subtitle")}</p>

      <div className="mb-5 min-w-0">
        <LocalAreaPicker />
      </div>

      {area && jobs.length > 0 && broadcast.available && (
        <p className="text-muted-foreground mb-3 text-sm">
          {ta("broadcastNote")}
        </p>
      )}

      {/* One tap applies to the best matches below (0119 resume_broadcast);
          only worth offering when there are matches to send to. */}
      {jobs.length > 0 ? (
        <BroadcastCard
          locale={locale}
          available={broadcast.available}
          left={broadcastsLeft(broadcast)}
        />
      ) : null}

      {jobs.length === 0 ? (
        <EmptyState
          icon={<Sparkles />}
          title={t("empty")}
          description={t("emptyHint")}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link
                href="/resumes/new"
                className={cn(buttonVariants({ variant: "ink", size: "sm" }))}
              >
                {t("completeResume")}
              </Link>
              <Link
                href="/jobs"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                )}
              >
                {t("browseAll")}
              </Link>
            </div>
          }
        />
      ) : (
        <ul className="space-y-3">
          {jobs.map((j) => (
            <li key={j.id}>
              <JobCard job={j} saved={savedIds.has(j.id)} />
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}
