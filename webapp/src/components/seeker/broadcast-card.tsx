"use client";

import { Loader2, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";

import { buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { broadcastResume } from "@/lib/actions/seeker-plus";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * "Send my résumé" (0119 `resume_broadcast`): applies to up to five of the
 * best-matching open vacancies in one tap. Without the plan the card says
 * what it does and links to the plans.
 */
export function BroadcastCard({
  locale,
  available,
  left,
}: {
  locale: string;
  available: boolean;
  /** Broadcasts left this month; null = no limit. */
  left: number | null;
}) {
  const t = useTranslations("seekerPlus.broadcast");
  const tc = useTranslations("common");
  const router = useRouter();
  const [pending, start] = useTransition();

  return (
    <div className="border-border bg-card mb-6 rounded-2xl border p-5">
      <div className="flex items-start gap-3">
        <span className="bg-muted text-primary-ink flex size-10 shrink-0 items-center justify-center rounded-xl">
          <Send className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-foreground font-semibold">{t("title")}</p>
          <p className="text-muted-foreground mt-1 text-sm">
            {available ? t("body") : t("lockedBody")}
          </p>
          {available && left !== null ? (
            <p className="text-muted-foreground mt-1 text-xs tabular-nums">
              {t("left", { count: left })}
            </p>
          ) : null}
        </div>
      </div>
      {available ? (
        <button
          type="button"
          disabled={pending || left === 0}
          onClick={() =>
            start(async () => {
              const res = await broadcastResume(locale);
              if (res.sent !== undefined) {
                toast({
                  title:
                    res.sent > 0
                      ? t("sent", { count: res.sent })
                      : t("noneSent"),
                  description: res.sent > 0 ? undefined : t("noneSentBody"),
                });
                router.refresh();
              } else if (res.limit !== undefined || res.locked) {
                toast({
                  title:
                    res.limit !== undefined
                      ? t("limit", { count: res.limit })
                      : t("lockedTitle"),
                  href: "/tariflar",
                  actionLabel: t("cta"),
                  duration: 10000,
                });
              } else {
                toast({ title: tc("error"), variant: "error" });
              }
            })
          }
          className={cn(
            buttonVariants({ variant: "ink", size: "sm" }),
            "mt-4 gap-2",
          )}
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : null}
          {t("action")}
        </button>
      ) : (
        <Link
          href="/tariflar"
          className={cn(buttonVariants({ size: "sm" }), "mt-4")}
        >
          {t("cta")}
        </Link>
      )}
    </div>
  );
}
