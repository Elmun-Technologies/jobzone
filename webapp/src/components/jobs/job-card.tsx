"use client";

import { BadgeCheck } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";

import { CommuteBadge } from "@/components/commute/commute-badge";
import { Link } from "@/i18n/navigation";
import type { Job } from "@/lib/data/types";
import {
  keepFiguresTogether,
  locationText,
  postedInfo,
  salaryText,
} from "@/lib/format";
import {
  employerInitial,
  isUnnamedEmployer,
  payEstimateText,
} from "@/lib/pay-estimate";
import { useNow } from "@/lib/use-now";

import { JobCardActions } from "./job-card-actions";
import { QuickApplyButton } from "./quick-apply-button";

/**
 * One fact in the card's meta line, with a middle dot before it. The line is
 * shifted left inside a clipping box, so the dot of whichever fact starts a
 * row falls outside and is cut off: no row ever begins with "·".
 */
const META_ITEM =
  "relative inline-flex min-w-0 items-center pl-4 before:absolute before:left-1.5 before:text-muted-foreground/60 before:content-['·']";
/**
 * The first fact of the line when it is known to be first (the place): no
 * dot at all, so the line can never open with "·" even where the clipping
 * above does not hold. The facts after it keep their dot.
 */
const META_FIRST = "relative inline-flex min-w-0 items-center pl-4";

export function JobCard({
  job,
  saved = false,
  archived = false,
}: {
  job: Job;
  saved?: boolean;
  /** Renders the archive button pressed, so tapping it restores the job. */
  archived?: boolean;
}) {
  const t = useTranslations("jobs");
  const locale = useLocale();
  const nowMs = useNow();
  // `per.*` is only defined for the known periods; a row carrying anything
  // else falls back to a bare amount rather than throwing on a missing key.
  const perKey = `per.${job.salaryPeriod}`;
  const salary = salaryText(job, t.has(perKey) ? t(perKey) : null, locale);
  const loc = locationText(job);
  const employer = isUnnamedEmployer(job)
    ? t("employerUnnamed")
    : job.companyName;
  // Listing-tier visuals from boostKind (legacy boosts map to the nearest tier).
  const glow =
    job.boostKind === "brand" ||
    job.boostKind === "premium" ||
    job.boostKind === "featured";
  const standout = job.boostKind === "premium" || job.boostKind === "top";

  const typeLabel =
    job.jobType && t.has(`type.${job.jobType}`)
      ? t(`type.${job.jobType}`)
      : job.jobType;
  const modelLabel =
    job.workingModel && t.has(`model.${job.workingModel}`)
      ? t(`model.${job.workingModel}`)
      : job.workingModel;

  const info = nowMs == null ? null : postedInfo(job.postedAt, nowMs);
  let timeText = "";
  if (info) {
    if (info.dayOffset === 0) timeText = `${t("postedToday")} ${info.clock}`;
    else if (info.dayOffset === 1)
      timeText = `${t("postedYesterday")} ${info.clock}`;
    else timeText = t("daysAgo", { days: info.dayOffset });
  }
  // Same gate the job-detail page's QuickApplyButton already uses.
  const needsForm =
    job.requireCoverLetter || job.screeningQuestions.some((q) => q.required);
  // Only the saved list can render a closed vacancy — every other list reads
  // job_feed, which withholds them. There the record is the point, and the
  // job page would 404, so the card says so and stops being a link.
  const closed = job.status !== "open";
  // White card straight on the canvas — no border, a hairline on hover. A
  // paid listing gets a quiet ink hairline and a "Premium" label, not a
  // neon glow.
  const cardClass = `group @container/job relative isolate block rounded-3xl bg-card p-4 motion-safe:transition-all duration-200 sm:p-5 ${
    closed
      ? "opacity-75"
      : "motion-safe:hover:-translate-y-0.5 hover:shadow-[0_12px_32px_-12px_rgb(0_0_0/0.18)]"
  } ${
    standout || glow
      ? "ring-1 ring-foreground/15 hover:ring-foreground/30"
      : "ring-border/0 hover:ring-border ring-1"
  }`;
  const tierLabel = standout
    ? job.boostKind === "premium"
      ? t("tierPremium")
      : "TOP"
    : glow
      ? t("tierBrand")
      : job.boostActive
        ? "TOP"
        : null;

  // The facts a blue-collar seeker filters on, straight from the posting:
  // schedule, shift, official contract, women-friendly.
  const schedule =
    job.schedulePattern && job.schedulePattern !== "custom"
      ? job.schedulePattern.replace("_", "/")
      : null;
  const facts = [
    typeLabel,
    schedule,
    job.nightShift ? t("nightShift") : null,
    job.formalization === "employment_contract"
      ? t("formValues.employment_contract")
      : null,
    job.womenFriendly ? t("womenFriendly") : null,
    modelLabel && job.workingModel !== "onsite" ? modelLabel : null,
  ].filter((f): f is string => Boolean(f));

  const title = (
    <span className="line-clamp-2 [overflow-wrap:anywhere]">{job.title}</span>
  );
  return (
    <article className={cardClass}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 sm:gap-x-4">
        {/* Company logo or its initial. */}
        {job.companyLogoUrl ? (
          <Image
            src={job.companyLogoUrl}
            alt=""
            width={52}
            height={52}
            // Below-the-fold on a long list; browser handles native lazy.
            loading="lazy"
            // Fixed pixel size — one srcset entry is enough; Next still emits
            // width/height so layout doesn't shift on load.
            sizes="52px"
            className="ring-border size-11 shrink-0 rounded-2xl object-cover ring-1 sm:size-13"
          />
        ) : (
          <div
            aria-hidden
            className="bg-muted text-foreground flex size-11 shrink-0 items-center justify-center rounded-2xl text-lg font-bold sm:size-13"
          >
            {employerInitial(job)}
          </div>
        )}

        <div className="min-w-0 @lg/job:pr-36">
          {/* Stretch only the title link over the card. Actions sit above it
                as independent controls, including the early-access link. */}
          <h3 className="text-foreground min-w-0 text-[17px] leading-snug font-semibold">
            {closed ? (
              title
            ) : (
              <Link
                href={`/jobs/${job.id}`}
                prefetch={false}
                className="focus-visible:after:ring-ring after:absolute after:inset-0 after:z-10 after:rounded-3xl focus-visible:outline-none focus-visible:after:ring-2"
              >
                {title}
              </Link>
            )}
          </h3>
          <div className="text-muted-foreground mt-0.5 flex min-w-0 items-center gap-1 text-sm">
            <span className="truncate">
              {closed ? `${employer} · ${t("positionClosed")}` : employer}
            </span>
            {job.companyVerified ? (
              <BadgeCheck className="text-foreground size-4 shrink-0" />
            ) : null}
            {tierLabel ? (
              <span className="text-foreground ml-1 inline-flex shrink-0 items-center gap-1 text-xs font-semibold">
                <span
                  aria-hidden
                  className="bg-primary ring-foreground/20 size-1.5 rounded-full ring-1"
                />
                {tierLabel}
              </span>
            ) : null}
          </div>
        </div>
        <div className="col-span-full min-w-0 @lg/job:col-start-2">
          {/* The pay: the one number the card exists to show. Wraps, never
            truncates. */}
          <p
            className={`mt-3 [overflow-wrap:anywhere] ${
              salary
                ? "text-foreground text-lg font-extrabold tracking-tight tabular-nums sm:text-xl"
                : "text-muted-foreground text-sm font-semibold"
            }`}
          >
            {salary ? keepFiguresTogether(salary) : t("negotiable")}
            {!salary && job.payEstimate ? (
              <span className="font-normal">
                {" · "}
                {t("payUsually", {
                  range: payEstimateText(job.payEstimate, locale),
                })}
              </span>
            ) : null}
          </p>

          {/* Where, how far from home, and the facts a blue-collar seeker
            filters on — one quiet line, not a row of chips. */}
          <div className="mt-1 overflow-hidden">
            <p className="text-muted-foreground -ml-4 flex flex-wrap items-center gap-y-0.5 text-sm">
              {loc ? (
                <span className={META_FIRST}>
                  <span className="truncate">{loc}</span>
                </span>
              ) : null}
              <CommuteBadge
                plain
                lat={job.lat}
                lng={job.lng}
                className={META_ITEM}
              />
              {facts.map((f) => (
                <span key={f} className={META_ITEM}>
                  {f}
                </span>
              ))}
            </p>
          </div>

          <div className="border-border/70 mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t pt-2">
            <span
              className="text-muted-foreground inline-flex min-h-4 basis-full flex-wrap items-center gap-1.5 text-xs @lg/job:basis-auto"
              suppressHydrationWarning
            >
              {info?.fresh ? (
                <>
                  <span
                    aria-hidden
                    className="size-1.5 rounded-full bg-green-600"
                  />
                  <span className="text-foreground font-semibold">
                    {t("justPosted")}
                  </span>
                  {timeText ? <span aria-hidden>·</span> : null}
                </>
              ) : null}
              {timeText}
            </span>
            <div className="relative z-20 -ml-2 @lg/job:absolute @lg/job:top-4 @lg/job:right-4 @lg/job:ml-0">
              <JobCardActions
                jobId={job.id}
                initialSaved={saved}
                initialDismissed={archived}
                category={job.categoryName}
              />
            </div>
            {/* An imported vacancy (0110) takes no applications here: its page
              sends the seeker to the source. */}
            {closed || job.sourceUrl ? null : (
              <div className="relative z-20 max-w-full">
                <QuickApplyButton
                  jobId={job.id}
                  needsForm={needsForm}
                  category={job.categoryName}
                  tone="ink"
                  className="min-h-11 max-w-full px-3 py-2 text-center text-sm"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
