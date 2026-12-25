import { getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * "Is this company yours?" beside an employer nobody runs here yet: on its
 * profile and on every vacancy of it, because an owner who was sent a link
 * lands on the vacancy, not on the profile.
 *
 * Without [companyId] the advert named no employer (it stands under its
 * channel's name), so there is no profile to take: the offer is to open one.
 */
export async function ClaimOffer({
  companyId,
  compact = false,
}: {
  companyId: string | null;
  /** In a narrow column: stacked, with a full-width button. */
  compact?: boolean;
}) {
  const t = await getTranslations("companyClaim");
  return (
    <aside
      className={cn(
        "bg-card flex flex-wrap items-center justify-between gap-4",
        compact
          ? "rounded-[2rem] p-6"
          : "border-border mt-6 rounded-2xl border p-5",
      )}
    >
      <div className="max-w-lg min-w-0">
        <h2 className="text-foreground text-base font-bold text-balance">
          {t(companyId ? "question" : "questionJob")}
        </h2>
        <p className="text-muted-foreground mt-1 text-sm text-pretty">
          {t(companyId ? "offerHint" : "offerHintJob")}
        </p>
      </div>
      <Link
        href={
          companyId
            ? { pathname: "/employer/onboarding", query: { claim: companyId } }
            : "/employer/onboarding"
        }
        className={cn(
          buttonVariants({ variant: "ink", size: "md" }),
          compact && "w-full",
        )}
      >
        {t(companyId ? "claim" : "openProfile")}
      </Link>
    </aside>
  );
}
