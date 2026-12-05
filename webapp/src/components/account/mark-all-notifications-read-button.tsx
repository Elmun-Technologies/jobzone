"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";

import { useSession } from "@/components/auth/session-provider";
import { buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { markAllNotificationsRead } from "@/lib/actions/notifications";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * Bulk "mark all as read" button. Updates the server, syncs the client-side
 * header unread badge (`SessionProvider`), and refreshes the server list once
 * the write commits.
 */
export function MarkAllNotificationsReadButton({ label }: { label: string }) {
  const locale = useLocale();
  const tc = useTranslations("common");
  const router = useRouter();
  const { refresh: refreshSession } = useSession();
  const [pending, startTransition] = useTransition();

  function markAll() {
    startTransition(async () => {
      let ok = false;
      try {
        const res = await markAllNotificationsRead(locale);
        ok = res.ok;
      } catch {
        // Network error falls through to localized error toast.
      }
      if (ok) {
        refreshSession();
        router.refresh();
      } else {
        toast({ title: tc("error"), variant: "error" });
      }
    });
  }

  return (
    <button
      type="button"
      onClick={markAll}
      disabled={pending}
      className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
    >
      {label}
    </button>
  );
}
