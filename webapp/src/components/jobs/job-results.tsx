"use client";

import { Sparkles, SearchX } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { EmptyState } from "@/components/ui/states";
import { loadMoreJobs } from "@/lib/actions/jobs";
import type { Job, JobQuery } from "@/lib/data/types";
import { relaxedSearchLinks } from "@/lib/job-search";
import { cn } from "@/lib/utils";

import { JobCard } from "./job-card";

/**
 * Renders the jobs grid and a "Load more" control that appends the next page
 * via a server action. Remount it (key on the active query) to reset to a
 * fresh first page when filters change.
 */
export function JobResults({
  initial,
  savedIds,
  query,
  total,
  pageSize,
  view,
  filtered,
  localOrder = false,
}: {
  initial: Job[];
  savedIds: string[];
  query: JobQuery;
  total: number;
  pageSize: number;
  view: "list" | "grid";
  /** Whether any search or filter is set: zero results then mean "loosen the
   * filters", not "there is nothing here yet". */
  filtered: boolean;
  localOrder?: boolean;
}) {
  const t = useTranslations("jobs");
  const tc = useTranslations("common");
  const pay = useTranslations("explore.map");
  const [jobs, setJobs] = useState<Job[]>(initial);
  // Count consumed rows even when a moved vacancy appears on two pages.
  const [offset, setOffset] = useState(initial.length);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const saved = new Set(savedIds);

  function loadMore() {
    startTransition(async () => {
      const more = await loadMoreJobs(query, offset, localOrder);
      setOffset((old) => old + more.length);
      if (more.length < pageSize) setDone(true);
      setJobs((prev) => {
        const seen = new Set(prev.map((j) => j.id));
        return [...prev, ...more.filter((j) => !seen.has(j.id))];
      });
    });
  }

  // Nothing at all yet (launch week, an empty market): say so plainly and
  // offer what a visitor can already do, instead of blaming filters they
  // never set.
  if (!jobs.length && !filtered && query.daily)
    return (
      <EmptyState
        icon={<SearchX />}
        title={pay("dailyEmpty")}
        description={pay("dailyEmptyBody")}
        action={
          <Link
            className={cn(buttonVariants({ variant: "primary" }))}
            href="/jobs"
          >
            {pay("regular")}
          </Link>
        }
      />
    );

  if (jobs.length === 0 && !filtered)
    return (
      <EmptyState
        icon={<Sparkles />}
        title={t("marketEmptyTitle")}
        description={t("marketEmptyBody")}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link
              href="/resumes/new"
              className={cn(buttonVariants({ variant: "primary" }))}
            >
              {t("marketEmptyResume")}
            </Link>
            <Link
              href="/employer/jobs/new"
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              {t("marketEmptyPost")}
            </Link>
          </div>
        }
      />
    );

  if (jobs.length === 0)
    return (
      <EmptyState
        icon={<SearchX />}
        title={t("resultsZero")}
        description={t("resultsZeroHint")}
        action={<RelaxSearch />}
      />
    );

  const hasMore = !done && offset < total;

  return (
    <div>
      <ul
        className={cn(
          "grid gap-2 sm:gap-3",
          view === "grid" ? "sm:grid-cols-2" : "grid-cols-1",
        )}
      >
        {jobs.map((job) => (
          <li key={job.id}>
            <JobCard job={job} saved={saved.has(job.id)} />
          </li>
        ))}
      </ul>

      {hasMore ? (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={loadMore}
            disabled={pending}
            className={cn(buttonVariants({ variant: "outline", size: "md" }))}
          >
            {pending ? tc("loading") : t("loadMore")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function RelaxSearch() {
  const t = useTranslations("jobSearch");
  const params = useSearchParams();
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {relaxedSearchLinks(params.toString()).map(({ href, label }, index) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          className={cn(
            buttonVariants({ variant: index === 0 ? "primary" : "outline" }),
            "h-auto min-h-11 whitespace-normal",
          )}
        >
          {t(label)}
        </Link>
      ))}
    </div>
  );
}
