"use client";

import { BadgeCheck } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";

import { CommuteBadge } from "@/components/commute/commute-badge";
import { Link } from "@/i18n/navigation";
import type { Job } from "@/lib/data/types";
import { schedulePatternLabel } from "@/lib/format";
import { employerInitial, isUnnamedEmployer } from "@/lib/pay-estimate";
import { cn } from "@/lib/utils";

import { mapJobHref, useMapSalary } from "./map-pay";

/**
 * One vacancy beside (desktop) or under (phone) the /explore map: who, the
 * pay, how far from home and the work type — what a seeker compares while
 * looking at pins. `active` mirrors the highlighted pin.
 *
 * [exactLat]/[exactLng] are the posting's own coordinates: a job without an
 * exact address is drawn on the map at its city centre, and a distance to
 * that stand-in would be made up, so the badge only uses the real ones.
 */
export function MapListRow({
  job,
  exactLat,
  exactLng,
  active = false,
  className,
  onHover,
}: {
  job: Job;
  exactLat: number | null;
  exactLng: number | null;
  active?: boolean;
  className?: string;
  onHover?: (jobId: string | null) => void;
}) {
  const t = useTranslations("jobs");
  const local = useTranslations("explore.map");
  const mapSalary = useMapSalary();
  const pill = mapSalary(job);
  const type =
    job.jobType && t.has(`type.${job.jobType}`)
      ? t(`type.${job.jobType}`)
      : null;
  const meta = [
    exactLat == null || exactLng == null ? local("estimated") : null,
    type,
    schedulePatternLabel(job.schedulePattern),
    job.city,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Link
      href={mapJobHref(job)}
      prefetch={false}
      data-row-id={job.id}
      onMouseEnter={onHover ? () => onHover(job.id) : undefined}
      onMouseLeave={onHover ? () => onHover(null) : undefined}
      onFocus={onHover ? () => onHover(job.id) : undefined}
      onBlur={onHover ? () => onHover(null) : undefined}
      className={cn(
        "bg-card flex gap-3 rounded-2xl border p-3 transition-[border-color,box-shadow] duration-200",
        active
          ? "border-foreground shadow-[0_8px_24px_-12px_rgb(10_10_10/0.35)]"
          : "border-border hover:border-foreground/30",
        className,
      )}
    >
      {job.companyLogoUrl ? (
        <Image
          src={job.companyLogoUrl}
          alt=""
          width={44}
          height={44}
          sizes="44px"
          loading="lazy"
          className="ring-border size-11 shrink-0 rounded-xl object-cover ring-1"
        />
      ) : (
        <div
          aria-hidden
          className="bg-muted text-foreground flex size-11 shrink-0 items-center justify-center rounded-xl text-base font-bold"
        >
          {employerInitial(job)}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-foreground truncate text-[15px] leading-5 font-semibold">
          {job.title}
        </p>
        <p className="text-muted-foreground flex min-w-0 items-center gap-1 text-[13px] leading-5">
          <span className="truncate">
            {isUnnamedEmployer(job) ? t("employerUnnamed") : job.companyName}
          </span>
          {job.companyVerified ? (
            <BadgeCheck className="text-foreground size-3.5 shrink-0" />
          ) : null}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
          <span
            className={cn(
              "max-w-full text-[15px] font-bold [overflow-wrap:anywhere] tabular-nums",
              pill ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {pill ?? t("negotiable")}
          </span>
          <CommuteBadge lat={exactLat} lng={exactLng} />
        </div>
        {meta ? (
          <p className="text-muted-foreground mt-0.5 truncate text-xs">
            {meta}
          </p>
        ) : null}
      </div>
    </Link>
  );
}
