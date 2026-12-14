"use client";

import { Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { buyScreeningPack } from "@/lib/actions/ai-screening";
import type { ScreeningPack } from "@/lib/ai-screening";
import { groupNumber, uzsLabel } from "@/lib/format";
import { useRouter } from "@/i18n/navigation";

/**
 * Packs of AI interviews, paid from the Hamyon. A tap asks once more before
 * money moves; a short balance points at the top-up page.
 */
export function BuyPackButtons({
  packs,
  jobId,
}: {
  packs: ScreeningPack[];
  jobId: string;
}) {
  const t = useTranslations("aiScreening");
  const locale = useLocale();
  const router = useRouter();
  const [asking, setAsking] = useState<number | null>(null);
  const [pending, start] = useTransition();

  function buy(size: number) {
    start(async () => {
      const res = await buyScreeningPack(size, locale, jobId);
      setAsking(null);
      if (res.ok) {
        toast({ title: t("packBought", { count: size }), variant: "success" });
        router.refresh();
      } else if (res.error === "insufficientFunds") {
        toast({
          title: t("packNoFunds"),
          href: `/${locale}/employer/wallet`,
          actionLabel: t("packTopUp"),
          variant: "error",
          duration: 10000,
        });
      } else {
        toast({ title: t("errorFailed"), variant: "error" });
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {packs.map((p) => {
        const price = `${groupNumber(p.priceUzs)} ${uzsLabel(locale)}`;
        return asking === p.size ? (
          <div
            key={p.size}
            className="border-border flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm"
          >
            <span className="text-foreground mr-auto">
              {t("packConfirm", { count: p.size, price })}
            </span>
            <Button
              type="button"
              variant="ink"
              size="sm"
              disabled={pending}
              onClick={() => buy(p.size)}
            >
              {pending ? <Loader2 className="animate-spin" /> : null}
              {t("packConfirmYes")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => setAsking(null)}
            >
              {t("packConfirmNo")}
            </Button>
          </div>
        ) : (
          <button
            key={p.size}
            type="button"
            disabled={pending}
            onClick={() => setAsking(p.size)}
            className="border-border bg-card hover:bg-muted dark:bg-muted dark:hover:bg-muted/70 flex min-h-11 items-center justify-between gap-3 rounded-xl border px-4 py-2 text-left text-sm transition-colors disabled:opacity-50"
          >
            <span className="text-foreground font-medium">
              {t("packName", { count: p.size })}
            </span>
            <span className="text-muted-foreground tabular-nums">{price}</span>
          </button>
        );
      })}
    </div>
  );
}
