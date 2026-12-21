import { getTranslations } from "next-intl/server";
import { getEmployerQuota } from "@/lib/data/employer-plan";
import { getSavedSearches } from "@/lib/data/saved-searches";
import type { Plan } from "@/lib/subscriptions";
import { planAdvice } from "@/lib/plan-advice";
import { hiringCopy } from "./copy";

export async function PlanHint({
  plans,
  current,
  locale,
}: {
  plans: Plan[];
  current: string | null;
  locale: string;
}) {
  if (!plans.length) return null;
  const quota =
    plans[0].audience === "employer"
      ? await getEmployerQuota()
      : await getSavedSearches()
          .then((rows) => rows.length)
          .catch(() => 0);
  const hint = planAdvice(plans, current, quota);
  if (!hint) return null;
  const t = await getTranslations("tariffs.features"),
    h = hiringCopy(locale);
  return (
    <aside className="border-border bg-card mb-4 rounded-2xl border p-4 text-sm">
      <p className="text-muted-foreground">{h("usage")}</p>
      {hint.needed.map((n) => (
        <p key={n.key}>
          {t(n.key + ".title")} · {n.used} / {n.max} →{" "}
          {Number(hint.best.entitlements[n.key]) < 0
            ? "∞"
            : hint.best.entitlements[n.key]}
        </p>
      ))}
      <strong>
        {h("suggest")} · {hint.best.name}
      </strong>
    </aside>
  );
}
