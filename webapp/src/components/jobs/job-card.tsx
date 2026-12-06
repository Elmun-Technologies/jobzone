"use client";

import { BadgeCheck, Clock, MapPin } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";

import { CommuteBadge } from "@/components/commute/commute-badge";
import { Link } from "@/i18n/navigation";
import type { Job } from "@/lib/data/types";
import {
  keepFiguresTogether,
  locationText,
  postedInfo,
  salaryText,
} from "@/lib/format";
import { useNow } from "@/lib/use-now";

import { JobCardActions } from "./job-card-actions";
import { QuickApplyButton } from "./quick-apply-button";

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="bg-muted text-foreground/80 rounded-full px-2.5 py-1 text-xs font-medium">
      {children}
    </span>
  );
}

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
  const nowMs = useNow();
  // `per.*` is only defined for the known periods; a row carrying anything
  // else falls back to a bare amount rather than throwing on a missing key.
  const perKey = `per.${job.salaryPeriod}`;
  const salary = salaryText(job, t.has(perKey) ? t(perKey) : null);
  const loc = locationText(job);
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
  // White card straight on the canvas — no border, a ring on hover. A paid
  // "standout" listing keeps the volt ring so it still reads as promoted.
  const cardClass = `group block rounded-3xl bg-card p-4 transition-all duration-200 sm:p-5 ${
    closed
      ? "opacity-75"
      : "hover:-translate-y-0.5 hover:shadow-[0_12px_32px_-12px_rgb(0_0_0/0.18)]"
  } ${
    standout
      ? "ring-primary shadow-[0_6px_28px_-8px_rgba(199,251,0,0.55)] ring-2"
      : "ring-border/0 hover:ring-border ring-1"
  }`;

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

  const body = (
    <>
      <div className="flex gap-3">
        {/* Company logo or brand-initial fallback. The seed_prod placeholder
            path is gone; every logo now either comes from Supabase Storage
            (real employer upload) or is null → we render the volt initial. */}
        {job.companyLogoUrl ? (
          <Image
            src={job.companyLogoUrl}
            alt={job.companyName}
            width={52}
            height={52}
            // Below-the-fold on a long list; browser handles native lazy.
            loading="lazy"
            // Fixed pixel size — one srcset entry is enough; Next still emits
            // width/height so layout doesn't shift on load.
            sizes="52px"
            className={`ring-border size-11 shrink-0 rounded-2xl object-cover ring-1 sm:size-13 ${
              glow
                ? "ring-primary shadow-[0_0_12px_rgba(199,251,0,0.55)] ring-2"
                : ""
            }`}
          />
        ) : (
          <div
            className={`bg-muted text-foreground flex size-11 shrink-0 items-center justify-center rounded-2xl text-lg font-bold sm:size-13 ${
              glow
                ? "ring-primary shadow-[0_0_12px_rgba(199,251,0,0.55)] ring-2"
                : ""
            }`}
          >
            {job.companyName.charAt(0).toUpperCase()}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {/* flex-wrap: a long title takes the line and the tier badge
                  drops under it, instead of squeezing the title to one
                  letter beside the badge on a narrow phone. */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {/* Wrap to two lines instead of truncating — on a phone the
                    single-line ellipsis left 4-6 characters of the title. */}
                <h3 className="text-foreground line-clamp-2 min-w-0 font-semibold">
                  {job.title}
                </h3>
                {standout ? (
                  <span className="bg-primary text-primary-foreground shrink-0 rounded-full px-2 py-0.5 text-xs font-bold">
                    {job.boostKind === "premium" ? t("tierPremium") : "TOP"}
                  </span>
                ) : glow ? (
                  <span className="border-primary text-foreground shrink-0 rounded-full border px-2 py-0.5 text-xs font-bold">
                    {t("tierBrand")}
                  </span>
                ) : job.boostActive ? (
                  <span className="bg-primary text-primary-foreground shrink-0 rounded-full px-2 py-0.5 text-xs font-bold">
                    TOP
                  </span>
                ) : null}
              </div>
              <div className="text-muted-foreground mt-0.5 flex items-center gap-1 text-sm">
                <span className="truncate">
                  {closed
                    ? `${job.companyName} · ${t("positionClosed")}`
                    : job.companyName}
                </span>
                {job.companyVerified ? (
                  <BadgeCheck className="text-primary-ink size-4 shrink-0" />
                ) : null}
              </div>
            </div>
            <JobCardActions
              jobId={job.id}
              initialSaved={saved}
              initialDismissed={archived}
              category={job.categoryName}
            />
          </div>

          {/* Where, and how far from home — the commute decides the job. */}
          {loc || (job.lat != null && job.lng != null) ? (
            <div className="text-muted-foreground mt-1 flex items-center gap-1.5 text-sm">
              {loc ? (
                <>
                  <MapPin className="size-3.5 shrink-0" />
                  <span className="min-w-0 truncate">{loc}</span>
                </>
              ) : null}
              <CommuteBadge lat={job.lat} lng={job.lng} />
            </div>
          ) : null}

          {facts.length > 0 ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {facts.map((f) => (
                <Chip key={f}>{f}</Chip>
              ))}
            </div>
          ) : null}

          {info ? (
            <div
              className="mt-2 flex items-center gap-2 text-xs"
              suppressHydrationWarning
            >
              {info.fresh ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 font-semibold text-green-700 dark:bg-green-500/15 dark:text-green-400">
                  <span className="size-1.5 rounded-full bg-current" />
                  {t("justPosted")}
                </span>
              ) : null}
              {timeText ? (
                <span className="text-muted-foreground inline-flex items-center gap-1">
                  <Clock className="size-3.5" />
                  {timeText}
                </span>
              ) : null}
            </div>
          ) : null}

          {/* Salary + one-tap apply share the footer row — the two things a
              seeker actually decides on, given equal visual weight. The card
              is one big <Link>; stop the tap from also navigating. */}
          {/* Wraps instead of truncating: a salary cut to "6 000 000 - 8 00…"
              hides the one number the card exists to show, so the apply
              button drops to its own line when both do not fit. */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span
              className={`min-w-0 ${
                salary
                  ? "text-foreground text-lg font-extrabold tracking-tight sm:text-xl"
                  : "text-muted-foreground text-sm font-semibold"
              }`}
            >
              {salary ? keepFiguresTogether(salary) : t("negotiable")}
            </span>
            <div
              className="shrink-0"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              <QuickApplyButton
                jobId={job.id}
                needsForm={needsForm}
                category={job.categoryName}
                className="h-9 px-4 text-sm"
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );

  // A closed vacancy is not a link: its page would 404. The card stays, since
  // in the saved list the record is the point.
  return closed ? (
    <div className={cardClass}>{body}</div>
  ) : (
    <Link href={`/jobs/${job.id}`} className={cardClass}>
      {body}
    </Link>
  );
}
