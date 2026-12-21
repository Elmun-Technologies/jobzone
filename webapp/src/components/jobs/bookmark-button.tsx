"use client";

import { Bookmark } from "lucide-react";
import { useTranslations } from "next-intl";

import { useBookmark } from "@/components/jobs/use-bookmark";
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
  const { shown, pending, toggle, pop } = useBookmark(jobId, initial, category);

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={shown}
      aria-label={shown ? t("saved") : t("save")}
      className={cn(
        "border-border hover:bg-muted inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors disabled:opacity-60 motion-safe:active:scale-95",
        shown
          ? "border-ink dark:border-foreground bg-ink text-ink-foreground dark:bg-foreground dark:text-background"
          : "text-foreground",
        className,
      )}
    >
      <Bookmark
        className={cn("size-4", pop && "tap-pop")}
        fill={shown ? "currentColor" : "none"}
      />
      {shown ? t("saved") : t("save")}
    </button>
  );
}
