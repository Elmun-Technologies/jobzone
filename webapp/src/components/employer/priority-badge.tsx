import { ArrowUp } from "lucide-react";
import { getTranslations } from "next-intl/server";

/**
 * Marks an application the seeker sent on a plan with application priority
 * (0115). The database stamps it at insert and sorts it first; this only says
 * why it sits on top.
 */
export async function PriorityBadge() {
  const t = await getTranslations("employer");
  return (
    <span
      title={t("priorityHint")}
      className="bg-primary/15 text-primary-ink mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold"
    >
      <ArrowUp aria-hidden="true" className="size-3" />
      {t("priority")}
    </span>
  );
}
