"use client";

import {
  Bell,
  Briefcase,
  FileText,
  MessageCircle,
  Star,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { useSession } from "@/components/auth/session-provider";
import { toast } from "@/components/ui/toast";
import { markNotificationRead } from "@/lib/actions/notifications";
import type { NotificationKind } from "@/lib/data/notifications";
import { useRouter } from "@/i18n/navigation";

const ICONS: Record<NotificationKind, LucideIcon> = {
  job_match: Briefcase,
  message: MessageCircle,
  application_update: FileText,
  new_applicant: UserPlus,
  review: Star,
  system: Bell,
};

/**
 * One notification. Clicking marks it read, refreshes the header bell's unread
 * count once the DB update succeeds, and deep-links to its destination — or,
 * for informational rows with no destination, waits for the server write
 * before calling `router.refresh()` so the repaint never races the update.
 */
export function NotificationRow({
  id,
  kind,
  title,
  body,
  meta,
  unread,
  href,
}: {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  /** Preformatted, hydration-safe timestamp ("01.07.2026 · 18:29"). */
  meta: string;
  unread: boolean;
  /** Locale-relative destination ("/jobs/…"), or null for informational rows. */
  href: string | null;
}) {
  const router = useRouter();
  const locale = useLocale();
  const tc = useTranslations("common");
  const { refresh: refreshSession } = useSession();
  const [optimisticRead, setOptimisticRead] = useState(false);
  const [pending, setPending] = useState(false);
  const isUnread = unread && !optimisticRead;
  const Icon = ICONS[kind];

  function open() {
    if (href) {
      if (isUnread && !pending) {
        setPending(true);
        setOptimisticRead(true);
        void markNotificationRead(id, locale)
          .then((res) => {
            if (res.ok) {
              refreshSession();
            } else {
              setOptimisticRead(false);
            }
          })
          .catch(() => {
            setOptimisticRead(false);
          })
          .finally(() => {
            setPending(false);
          });
      }
      router.push(href);
      return;
    }

    if (!isUnread || pending) return;
    setPending(true);
    setOptimisticRead(true);
    void (async () => {
      let ok = false;
      try {
        const res = await markNotificationRead(id, locale);
        ok = res.ok;
      } catch {
        // Network failures fall through to the rollback + error toast below.
      }
      setPending(false);
      if (ok) {
        refreshSession();
        router.refresh();
      } else {
        setOptimisticRead(false);
        toast({ title: tc("error"), variant: "error" });
      }
    })();
  }

  return (
    <li>
      <button
        type="button"
        onClick={open}
        disabled={!href && pending}
        className="hover:bg-muted/50 flex w-full items-start gap-3 p-4 text-left transition-colors disabled:opacity-70"
      >
        <span
          className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full ${
            isUnread
              ? "bg-foreground/10 text-foreground"
              : "bg-muted text-muted-foreground"
          }`}
        >
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span
              className={`text-foreground block truncate text-sm ${
                isUnread ? "font-semibold" : "font-medium"
              }`}
            >
              {title}
            </span>
            <span className="text-muted-foreground shrink-0 text-xs">
              {meta}
            </span>
          </span>
          {body ? (
            <span className="text-muted-foreground mt-0.5 block truncate text-sm">
              {body}
            </span>
          ) : null}
        </span>
        {isUnread ? (
          <span
            aria-hidden
            className="bg-primary mt-2 size-2 shrink-0 rounded-full"
          />
        ) : null}
      </button>
    </li>
  );
}
