"use client";

import { useTranslations } from "next-intl";
import { JobCard } from "@/components/jobs/job-card";
import { Link } from "@/i18n/navigation";
import { track } from "@/lib/analytics/track";
import { useDiscovery } from "./discovery";
import { OtherJobs, useDiscoveryEvents } from "./discovery-picks";

export function ForYouGrid() {
  const { grid, seed, loadingArea } = useDiscovery();
  const t = useTranslations("home");
  const ref = useDiscoveryEvents<HTMLUListElement>("grid");
  if (loadingArea)
    return (
      <div
        aria-busy="true"
        className="mt-8 grid gap-3 md:grid-cols-2 lg:grid-cols-3"
      >
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="bg-muted h-48 rounded-2xl motion-safe:animate-pulse"
          />
        ))}
      </div>
    );
  if (!grid.length)
    return (
      <Link href="/jobs" className="mx-auto mt-6 block w-fit underline">
        {t("discovery.browse")}
      </Link>
    );
  return (
    <>
      <ul
        id="discovery-grid"
        ref={ref}
        className="mx-auto mt-8 grid w-full max-w-7xl grid-cols-1 gap-2 sm:gap-3 md:grid-cols-2 lg:grid-cols-3"
      >
        {grid.map((job, i) => (
          <li
            key={job.id}
            className={seed ? "rise-in min-w-0" : "min-w-0"}
            style={{ animationDelay: `${i * 40}ms` }}
            onClick={(event) => {
              if (
                event.target instanceof Element &&
                !event.target.closest("button") &&
                event.target.closest("a")
              ) {
                track("discovery_open", { surface: "grid", position: i + 1 });
              }
            }}
          >
            <JobCard job={job} />
          </li>
        ))}
      </ul>
      <div className="mt-6 flex justify-center">
        <OtherJobs surface="grid" />
      </div>
    </>
  );
}
