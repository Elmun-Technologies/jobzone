import { getTranslations } from "next-intl/server";
import { getEmployerQuota } from "@/lib/data/employer-plan";
import { createClient } from "@/lib/supabase/server";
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
  const usage =
    plans[0].audience === "seeker"
      ? ((
          await (
            await createClient()
          )
            .rpc("my_saved_search_quota")
            .maybeSingle()
        ).data as { used: number; quota: number | null } | null)
      : null;
  if (plans[0].audience === "seeker" && usage?.quota == null) return null;
  const hint = planAdvice(
    plans,
    current,
    usage ? usage.used : await getEmployerQuota(),
    usage?.quota,
  );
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
