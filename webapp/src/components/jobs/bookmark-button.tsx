"use client";

import { Bookmark } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import {
  useSavedJob,
  useSetSavedJob,
} from "@/components/jobs/saved-jobs-provider";
import { toast } from "@/components/ui/toast";
import { toggleBookmark } from "@/lib/actions/bookmark";
import { track } from "@/lib/analytics/track";
import { FOR_YOU } from "@/lib/for-you";
import { recordInterest } from "@/lib/interests";
import { cn } from "@/lib/utils";

/**
 * Save/unsave toggle. Optimistic; falls back to its previous state and sends a
 * signed-out user to sign-in. `initial` is computed on the server.
 */
export function BookmarkButton({
  jobId,
  initial,
  className,
  category,
}: {
  jobId: string;
  initial: boolean;
  /** The job's trade — what a save teaches "Siz uchun". */
  category?: string | null;
  className?: string;
}) {
  const t = useTranslations("bookmarks");
  const tc = useTranslations("common");
  const locale = useLocale();
  const hydrated = useSavedJob(jobId);
  const syncSavedJob = useSetSavedJob();
  const [saved, setSaved] = useState(initial);
  const [touched, setTouched] = useState(false);
  const shown = touched || hydrated === null ? saved : initial || hydrated;
  const [pending, startTransition] = useTransition();

  function onClick() {
    const previous = shown;
    const optimistic = !previous;
    setTouched(true);
    setSaved(optimistic);
    startTransition(async () => {
      try {
        const result = await toggleBookmark(jobId, previous);
        if (result.signedOut) {
          setSaved(initial);
          const next = encodeURIComponent(window.location.pathname);
          window.location.href = `/${locale}/sign-in?next=${next}`;
          return;
        }
        setSaved(result.saved);
        if (result.error) {
          toast({ title: tc("error"), variant: "error" });
          return;
        }
        syncSavedJob(jobId, result.saved);
        if (result.saved && !previous) {
          track("bookmark_added", { job_id: jobId });
          recordInterest(category, FOR_YOU.save);
        }
      } catch {
        setSaved(previous);
        toast({ title: tc("error"), variant: "error" });
      }
    });
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      aria-pressed={shown}
      aria-label={shown ? t("saved") : t("save")}
      className={cn(
        "border-border hover:bg-muted inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors disabled:opacity-60",
        shown ? "border-ink dark:border-foreground bg-ink text-ink-foreground dark:bg-foreground dark:text-background" : "text-foreground",
        className,
      )}
    >
      <Bookmark
        key={touched ? `saved-${shown}` : "initial"}
        className={cn("size-4", touched && "tap-pop")}
        fill={shown ? "currentColor" : "none"}
      />
      {shown ? t("saved") : t("save")}
    </button>
  );
}
