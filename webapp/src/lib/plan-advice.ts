import type { Plan } from "./subscriptions";
import type { EmployerQuota } from "./data/employer-plan";
export function planAdvice(
  plans: Plan[],
  current: string | null,
  quota: EmployerQuota | number,
) {
  const active = plans.find((p) =>
    current ? p.code === current : p.rank === 0,
  );
  if (!active) return null;
  const usage =
    typeof quota === "number"
      ? { saved_searches: quota }
      : {
          candidate_contacts: quota.contacts.used,
          candidate_invites: quota.invites.used,
          brand_listings: quota.brand.used,
        };
  const needed = Object.entries(usage).flatMap(([key, used]) => {
    const max = active.entitlements[key];
    return typeof max === "number" && max > 0 && used > 0 && used >= 0.8 * max
      ? [{ key, used, max }]
      : [];
  });
  if (!needed.length) return null;
  const best = plans
    .filter(
      (p) =>
        p.rank > active.rank &&
        p.audience === active.audience &&
        p.priceUzs > 0 &&
        p.durationDays === active.durationDays &&
        needed.every((n) => {
          const cap = p.entitlements[n.key];
          return (
            typeof cap === "number" &&
            (cap < 0 || cap > Math.max(n.max, n.used))
          );
        }),
    )
    .sort((a, b) => a.priceUzs - b.priceUzs || a.rank - b.rank)[0];
  return best ? { best, needed } : null;
}
