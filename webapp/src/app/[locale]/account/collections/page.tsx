import type { Metadata } from "next";
import { Layers, Lock } from "lucide-react";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { JobCard } from "@/components/jobs/job-card";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/states";
import { getCurrentUser } from "@/lib/auth/user";
import { getBookmarkedJobIds } from "@/lib/data/bookmarks";
import { getMyRole } from "@/lib/data/employer";
import { getCollectionJobs } from "@/lib/data/seeker-plus";
import { COLLECTION_KEYS, readCollectionKey } from "@/lib/seeker-plus";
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
    namespace: "seekerPlus.collections",
  });
  return { title: t("title"), robots: { index: false } };
}

// Auth-gated, per-user page (see account/page.tsx for why).
export const dynamic = "force-dynamic";

/**
 * Premium collections (0119): ready-made sets of open vacancies (high pay,
 * premium employers, drivers, no experience, women-friendly) on a plan with
 * `premium_collections` (everyone while subscriptions are off). Every vacancy
 * in them is also in the ordinary feed: a collection saves the searching.
 */
export default async function CollectionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const key = readCollectionKey((await searchParams).c);

  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/sign-in?next=/${locale}/account/collections`);
  if ((await getMyRole()) === "employer") redirect(`/${locale}/account`);

  const t = await getTranslations("seekerPlus.collections");
  const [jobs, savedIds] = await Promise.all([
    getCollectionJobs(key),
    getBookmarkedJobIds(),
  ]);

  return (
    <Container className="max-w-2xl py-10">
      <h1 className="text-foreground flex items-center gap-2 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        <Layers className="text-primary-ink size-6" aria-hidden="true" />
        {t("title")}
      </h1>
      <p className="text-muted-foreground mt-1 mb-5 text-sm">{t("subtitle")}</p>

      <nav
        aria-label={t("title")}
        className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1"
      >
        {COLLECTION_KEYS.map((k) => (
          <Link
            key={k}
            href={{ pathname: "/account/collections", query: { c: k } }}
            aria-current={k === key ? "page" : undefined}
            className={cn(
              buttonVariants({
                variant: k === key ? "ink" : "outline",
                size: "sm",
              }),
              "shrink-0",
            )}
          >
            {t(`keys.${k}`)}
          </Link>
        ))}
      </nav>

      {jobs === null ? (
        <div className="border-border rounded-2xl border border-dashed p-6 text-center">
          <Lock
            className="text-muted-foreground mx-auto size-6"
            aria-hidden="true"
          />
          <p className="text-foreground mt-3 font-semibold">
            {t("lockedTitle")}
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
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={<Layers />}
          title={t("emptyTitle")}
          description={t("emptyBody")}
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
