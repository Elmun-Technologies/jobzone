import { Bookmark } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { JobCard } from "@/components/jobs/job-card";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/states";
import { getCurrentUser } from "@/lib/auth/user";
import { getBookmarkedJobs } from "@/lib/data/bookmarks";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "bookmarks" });
  return { title: t("title"), robots: { index: false } };
}

// Per-user page (reads the session inside getBookmarkedJobs, whose catch
// swallows the cookies() dynamic signal). Without this Next.js statically
// bakes the guest render — a permanently empty list for signed-in users.
export const dynamic = "force-dynamic";

export default async function BookmarksPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/${locale}/sign-in?next=/${locale}/account/bookmarks`);
  }

  const t = await getTranslations("bookmarks");
  const ta = await getTranslations("applications");
  const jobs = await getBookmarkedJobs();

  return (
    <Container className="max-w-2xl py-12">
      <h1 className="text-foreground mb-6 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">{t("title")}</h1>
      {jobs.length === 0 ? (
        <EmptyState
          icon={<Bookmark />}
          title={t("empty")}
          description={t("emptyHint")}
          action={
            <Link
              href="/jobs"
              className={cn(buttonVariants({ variant: "ink", size: "sm" }))}
            >
              {ta("browseJobs")}
            </Link>
          }
        />
      ) : (
        <ul className="space-y-3">
          {jobs.map((job) => (
            <li key={job.id}>
              <JobCard job={job} saved />
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}
