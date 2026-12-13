"use client";

import { Check, Loader2, Zap } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { quickApply } from "@/lib/actions/apply";
import { track } from "@/lib/analytics/track";
import { FOR_YOU } from "@/lib/for-you";
import { recordInterest } from "@/lib/interests";
import { playSuccess } from "@/lib/sound";
import { cn } from "@/lib/utils";

/**
 * One-tap "apply with my résumé" button — the payoff of the map's "find a job,
 * apply in one tap" promise. Attempts quickApply; anything it can't satisfy is
 * routed, not dropped:
 *  - signedOut → sign-in (comes back to the apply page),
 *  - needsResume → the résumé builder,
 *  - needsForm (required screening / cover letter) → the full apply form,
 *  - ok / duplicate → shows an inline ✓ so the seeker can keep browsing.
 * `needsForm` is also known to the caller (from the job's screening), so an
 * ineligible job renders as a plain link to the form instead of a dead tap.
 */
export function QuickApplyButton({
  jobId,
  needsForm = false,
  className,
  category,
  tone = "primary",
}: {
  jobId: string;
  /** "ink" for list cards and map previews, where a row of volt buttons
   * shouted; the job page keeps the volt one, its single main action. */
  tone?: "primary" | "ink";
  /** The job's trade — an application is the strongest "Siz uchun" signal. */
  category?: string | null;
  /** The job has required screening / wants a cover letter — go straight to
   * the form rather than attempting a one-tap apply. */
  needsForm?: boolean;
  className?: string;
}) {
  const t = useTranslations("apply");
  const tt = useTranslations("tariffs");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [applied, setApplied] = useState<"sent" | "duplicate" | null>(null);
  const [failed, setFailed] = useState(false);
  const [earlyAccess, setEarlyAccess] = useState(false);

  const formHref = `/${locale}/jobs/${jobId}/apply`;
  const toneCls =
    tone === "ink"
      ? "bg-foreground text-background"
      : "bg-primary text-primary-foreground";
  const base =
    "inline-flex items-center justify-center gap-1.5 rounded-full font-semibold transition-opacity hover:opacity-90 disabled:opacity-60";

  function onClick() {
    // Fires the moment the seeker clicks "Apply" — the top-of-funnel signal
    // regardless of which branch the intent resolves to below.
    track("job_apply_click", { job_id: jobId, quick: !needsForm });
    if (needsForm) {
      router.push(formHref);
      return;
    }
    setFailed(false);
    setEarlyAccess(false);
    start(async () => {
      let res;
      try {
        res = await quickApply(jobId);
      } catch {
        setFailed(true);
        return;
      }
      if (res.signedOut) {
        router.push(`/${locale}/sign-in?next=${encodeURIComponent(formHref)}`);
      } else if (res.needsResume) {
        router.push(
          `/${locale}/resumes/new?next=${encodeURIComponent(formHref)}`,
        );
      } else if (res.needsForm) {
        router.push(formHref);
      } else if (res.earlyAccess) {
        setEarlyAccess(true);
      } else if (res.ok || res.duplicate) {
        // Quick path completed without a form — treat as a full apply submit,
        // matching the full-form apply flow so the conversion count is
        // comparable across the two paths.
        track("job_apply_submit", {
          job_id: jobId,
          path: "quick",
          duplicate: res.duplicate === true,
        });
        setApplied(res.duplicate ? "duplicate" : "sent");
        if (res.ok && !res.duplicate) recordInterest(category, FOR_YOU.apply);
        // Only for a real send. A duplicate means they had already applied —
        // congratulating them again for one tap would be a lie about what
        // just happened.
        if (res.ok && !res.duplicate) playSuccess();
      } else {
        setFailed(true);
      }
    });
  }

  if (applied) {
    return (
      <span
        className={cn(base, "success-pop cursor-default", toneCls, className)}
      >
        <Check className="size-4" />
        {t(applied === "duplicate" ? "alreadyApplied" : "quickApplied")}
      </span>
    );
  }

  return (
    <span className="inline-flex w-full flex-col items-center gap-1">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        className={cn(base, toneCls, className)}
      >
        {pending ? (
          <Loader2 className="size-4 animate-spin" />
        ) : needsForm ? null : (
          <Zap className="size-4" />
        )}
        {needsForm ? t("apply") : t("quickApply")}
      </button>
      {failed ? (
        <span role="alert" className="text-destructive text-xs">
          {t("errUnknown")}
        </span>
      ) : null}
      {earlyAccess ? (
        <span
          role="alert"
          className="text-muted-foreground text-center text-xs"
        >
          {t("errEarlyAccess")}{" "}
          <a
            href={`/${locale}/tariflar?for=seeker`}
            className="text-foreground underline"
          >
            {tt("title")}
          </a>
        </span>
      ) : null}
    </span>
  );
}
