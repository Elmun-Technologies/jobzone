import { Crown } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { cn } from "@/lib/utils";

/** «Premium ish beruvchi»: the company's owner is on a Pro plan (0118). */
export async function PremiumEmployerBadge({
  className,
}: {
  className?: string;
}) {
  const t = await getTranslations("company");
  return (
    <span
      className={cn(
        "bg-primary text-primary-foreground inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tracking-normal",
        className,
      )}
    >
      <Crown className="size-3.5" aria-hidden />
      {t("premiumEmployer")}
    </span>
  );
}
