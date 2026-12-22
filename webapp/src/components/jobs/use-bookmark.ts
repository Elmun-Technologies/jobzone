"use client";
import { useSession } from "@/components/auth/session-provider";

import { useLocale, useTranslations } from "next-intl";
import { useOptimistic, useState, useTransition } from "react";

import { useSavedJob } from "@/components/jobs/saved-jobs-provider";
import { toast } from "@/components/ui/toast";
import { toggleBookmark } from "@/lib/actions/bookmark";
import { track } from "@/lib/analytics/track";
import { FOR_YOU } from "@/lib/for-you";
import { recordInterest } from "@/lib/interests";
import { playSuccess, primeFeedback } from "@/lib/sound";

/** Card and detail buttons share optimistic state, rollback and conversion rules. */
export function useBookmark(
  jobId: string,
  initial: boolean,
  category?: string | null,
  onRemove?: () => void,
) {
  const t = useTranslations("common");
  const locale = useLocale();
  const { userId } = useSession();
  const [saved, confirm] = useSavedJob(jobId, initial);
  const [shown, optimistic] = useOptimistic(saved);
  const [pending, startTransition] = useTransition();
  const [added, setAdded] = useState(false);

  function toggle() {
    if (!shown) primeFeedback();
    setAdded(false);
    startTransition(async () => {
      optimistic(!shown);
      let result;
      try {
        result = await toggleBookmark(jobId, shown);
      } catch {
        toast({ title: t("error"), variant: "error" });
        return;
      }
      if (result.signedOut) {
        const next = encodeURIComponent(
          window.location.pathname + window.location.search,
        );
        window.location.href = `/${locale}/sign-in?next=${next}`;
        return;
      }
      if (result.error) {
        toast({ title: t("error"), variant: "error" });
        return;
      }
      confirm(result.saved);
      if (result.saved && !shown && !result.unchanged) {
        setAdded(true);
        playSuccess("save");
        track("bookmark_added", { job_id: jobId });
        recordInterest(category, FOR_YOU.save, userId);
      }
      if (!result.saved) onRemove?.();
    });
  }

  return { shown, pending, toggle, pop: added && shown && !pending };
}
