"use client";

import { Loader2, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";

import { toast } from "@/components/ui/toast";
import { highlightJob } from "@/lib/actions/plan-highlight";
import { EMPLOYER_PLANS_HREF } from "@/lib/plan-limit";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** Lights up an open vacancy with the plan's Brend / Premium look (0118). */
export function HighlightButton({
  jobId,
  locale,
  className,
}: {
  jobId: string;
  locale: string;
  className?: string;
}) {
  const t = useTranslations("employer");
  const tc = useTranslations("common");
  const router = useRouter();
  const [pending, start] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await highlightJob(jobId, locale);
          if (res.kind) {
            toast({
              title:
                res.kind === "premium"
                  ? t("highlightDonePremium")
                  : t("highlightDoneBrand"),
            });
            router.refresh();
          } else if (res.limit !== undefined || res.locked) {
            toast({
              title:
                res.limit !== undefined
                  ? t("highlightLimitTitle", { count: res.limit })
                  : t("highlightLockedTitle"),
              description: t("highlightLimitBody"),
              href: EMPLOYER_PLANS_HREF,
              actionLabel: t("planCta"),
              duration: 10000,
            });
          } else {
            toast({ title: tc("error"), variant: "error" });
          }
        })
      }
      className={cn("inline-flex items-center gap-1.5", className)}
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <Sparkles className="text-primary-ink size-4" />
      )}
      {t("highlight")}
    </button>
  );
}
