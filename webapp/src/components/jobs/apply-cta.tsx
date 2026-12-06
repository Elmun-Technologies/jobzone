"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { useSession } from "@/components/auth/session-provider";
import { QuickApplyButton } from "@/components/jobs/quick-apply-button";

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
  const currentKey = signedIn && userId ? `${userId}:${jobId}` : null;

  useEffect(() => {
    if (!signedIn || !userId) return;
    let cancelled = false;
    (async () => {
      try {
        // Dynamic: the vacancy page is the site's biggest indexable surface
        // and most of its visitors are signed out, so the Supabase client is
        // fetched only inside the branch that actually needs it.
        const { createClient } = await import("@/lib/supabase/client");
        const supabase = createClient();
        // Scoped to the caller explicitly, not left to RLS: the policy also
        // lets a job's owner read every application for it (0003), so filtering
        // on job_id alone would return other people's rows on the employer's
        // own vacancy — and `maybeSingle()` would then throw on the second.
        const { data } = await supabase
          .from("applications")
          .select("id")
          .eq("job_id", jobId)
          .eq("applicant_id", userId)
          .maybeSingle();
        if (!cancelled && data) setAppliedFor(`${userId}:${jobId}`);
      } catch {
        // Leave the button up — worst case they tap it and get the tick.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId, signedIn, userId]);

  if (currentKey && appliedFor === currentKey) {
    return (
      <p className="bg-muted text-muted-foreground mt-4 w-full rounded-full py-3 text-center text-sm font-semibold">
        {t("applied")}
      </p>
    );
  }

  return (
    <QuickApplyButton
      jobId={jobId}
      needsForm={needsForm}
      className={className}
      category={category}
    />
  );
}
