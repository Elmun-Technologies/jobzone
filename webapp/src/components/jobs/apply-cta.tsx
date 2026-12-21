"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

import { useSession } from "@/components/auth/session-provider";
import { QuickApplyButton } from "@/components/jobs/quick-apply-button";
import { cn } from "@/lib/utils";

// The desktop header, footer and mobile bar share one read while mounting.
// Only in-flight promises and mounted subscribers live here. Visiting again
// must read the current status (for example after withdrawing an application).
const checking = new Map<string, Promise<boolean>>();
const confirmed = new Set<(key: string, sender: string) => void>();

function checkApplication(userId: string, jobId: string) {
  const key = `${userId}:${jobId}`;
  const pending = checking.get(key);
  if (pending) return pending;
  const request = import("@/lib/supabase/client")
    .then(async ({ createClient }) => {
      // An employer can read other applicants' rows on their own opening too.
      const { data } = await createClient()
        .from("applications")
        .select("id")
        .eq("job_id", jobId)
        .eq("applicant_id", userId)
        .maybeSingle();
      return Boolean(data);
    })
    .catch(() => false)
    .finally(() => checking.delete(key));
  checking.set(key, request);
  return request;
}

/**
 * The vacancy page's primary action: "apply", or "you already applied".
 *
 * Which of the two it is depends on the visitor, and the vacancy page is the
 * site's largest indexable surface — so the question is asked in the browser
 * rather than on the server, which is what lets the page itself be prerendered
 * and served from the CDN.
 *
 * Until the answer arrives it shows the button. That is the honest default: it
 * is an offer to act, not a claim about who is looking, and a seeker who did
 * already apply gets the inline "already applied" tick from `quickApply`
 * instead of a duplicate.
 */
export function ApplyCta({
  jobId,
  needsForm,
  className,
  category,
}: {
  jobId: string;
  needsForm: boolean;
  category?: string | null;
  className?: string;
}) {
  const t = useTranslations("jobs");
  const { signedIn, userId } = useSession();
  const [appliedFor, setAppliedFor] = useState<string | null>(null);
  const instance = useId();
  const currentKey = signedIn && userId ? `${userId}:${jobId}` : null;

  useEffect(() => {
    if (!currentKey || !userId) return;
    let cancelled = false;
    void checkApplication(userId, jobId).then((applied) => {
      if (!cancelled && applied) setAppliedFor(currentKey);
    });
    // Let the tapped button keep its own success announcement and animation.
    function sync(key: string, sender: string) {
      if (currentKey === key && instance !== sender) setAppliedFor(key);
    }
    confirmed.add(sync);
    return () => {
      cancelled = true;
      confirmed.delete(sync);
    };
  }, [jobId, currentKey, userId, instance]);

  if (currentKey && appliedFor === currentKey) {
    return (
      <p
        className={cn(
          "bg-muted text-muted-foreground inline-flex items-center justify-center rounded-full text-center text-sm font-semibold",
          className,
        )}
      >
        {t("applied")}
      </p>
    );
  }

  return (
    <QuickApplyButton
      key={currentKey ?? jobId}
      onApplied={() => {
        if (currentKey)
          for (const notify of confirmed) notify(currentKey, instance);
      }}
      jobId={jobId}
      needsForm={needsForm}
      className={className}
      category={category}
    />
  );
}
