"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";

import { buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { requestVerification } from "@/lib/actions/seeker-plus";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** Files the caller's verification request (0119). */
export function VerificationRequestButton({
  locale,
  again,
}: {
  locale: string;
  /** The last request was turned down: the label says "ask again". */
  again: boolean;
}) {
  const t = useTranslations("seekerPlus.verification");
  const tc = useTranslations("common");
  const router = useRouter();
  const [pending, start] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await requestVerification(locale);
          if (res.ok) {
            toast({ title: t("requested") });
            router.refresh();
          } else {
            toast({ title: tc("error"), variant: "error" });
          }
        })
      }
      className={cn(buttonVariants({ variant: "ink", size: "sm" }), "gap-2")}
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {again ? t("requestAgain") : t("request")}
    </button>
  );
}
