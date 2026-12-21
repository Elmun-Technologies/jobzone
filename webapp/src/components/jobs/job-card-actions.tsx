"use client";
import { useSession } from "@/components/auth/session-provider";

import { Archive, Bookmark, Check, Share2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { useBookmark } from "@/components/jobs/use-bookmark";
import { toast } from "@/components/ui/toast";
import { useRouter } from "@/i18n/navigation";
import { toggleDismiss } from "@/lib/actions/dismiss";
import { FOR_YOU } from "@/lib/for-you";
import { recordInterest } from "@/lib/interests";
import { cn } from "@/lib/utils";

const iconButton =
  "inline-flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground motion-safe:active:scale-95 disabled:opacity-60";

/**
 * Share, save and archive controls sit above the card's stretched title link.
 * Bookmarking and archiving are optimistic with rollback + error
 * toast on failure, and bounce a signed-out user to sign-in.
 */
export function JobCardActions({
  jobId,
  initialSaved = false,
  initialDismissed = false,
  category,
}: {
  jobId: string;
  /** The job's trade — what a save or an archive teaches "Siz uchun". */
  category?: string | null;
  initialSaved?: boolean;
  /** True on the archived-jobs list, where the button un-archives. */
  initialDismissed?: boolean;
}) {
  const t = useTranslations("jobs");
  const tb = useTranslations("bookmarks");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const { shown, pending, toggle, pop } = useBookmark(
    jobId,
    initialSaved,
    category,
    initialSaved ? () => router.refresh() : undefined,
  );
  const { userId } = useSession();
  const [dismissed, setDismissed] = useState(initialDismissed);
  const [copied, setCopied] = useState(false);
  const [dismissPending, startDismissTransition] = useTransition();

  function cancel(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
  }

  function onBookmark(event: React.MouseEvent) {
    cancel(event);
    toggle();
  }

  function onDismiss(event: React.MouseEvent) {
    cancel(event);
    const previous = dismissed;
    setDismissed(!previous);
    startDismissTransition(async () => {
      try {
        const result = await toggleDismiss(jobId, previous);
        if (result.signedOut) {
          setDismissed(false);
          const next = encodeURIComponent(window.location.pathname);
          window.location.href = `/${locale}/sign-in?next=${next}`;
          return;
        }
        setDismissed(result.dismissed);
        if (result.error) {
          toast({ title: tc("error"), variant: "error" });
          return;
        }
        window.dispatchEvent(
          new CustomEvent("yolla:dismiss", {
            detail: { jobId, dismissed: result.dismissed },
          }),
        );
        if (result.dismissed && !previous) {
          recordInterest(category, FOR_YOU.dismiss, userId);
        }
        router.refresh();
      } catch {
        setDismissed(previous);
        toast({ title: tc("error"), variant: "error" });
      }
    });
  }

  async function onShare(event: React.MouseEvent) {
    cancel(event);
    const url = `${window.location.origin}/${locale}/jobs/${jobId}`;
    if (navigator.share) {
      try {
        await navigator.share({ url });
        return;
      } catch {
        // User dismissed the share sheet — fall through to copy.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable (insecure context) — nothing else to do.
    }
  }

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <button
        type="button"
        onClick={onShare}
        aria-label={t("share")}
        className={iconButton}
      >
        {copied ? (
          <Check className="text-primary-ink size-4" />
        ) : (
          <Share2 className="size-4" />
        )}
      </button>
      <button
        type="button"
        onClick={onBookmark}
        disabled={pending}
        aria-pressed={shown}
        aria-label={shown ? tb("saved") : tb("save")}
        className={cn(
          iconButton,
          shown && "text-primary-ink hover:text-primary-ink",
        )}
      >
        <Bookmark
          className={cn("size-4", pop && "tap-pop")}
          fill={shown ? "currentColor" : "none"}
        />
      </button>
      <button
        type="button"
        onClick={onDismiss}
        disabled={dismissPending}
        aria-pressed={dismissed}
        aria-label={dismissed ? t("dismissed") : t("dismiss")}
        title={dismissed ? t("dismissed") : t("dismiss")}
        className={cn(
          iconButton,
          dismissed && "text-primary-ink hover:text-primary-ink",
        )}
      >
        <Archive className="size-4" />
      </button>
    </div>
  );
}
