import type { Plan } from "./subscriptions";
import type { EmployerQuota } from "./data/employer-plan";
export function planAdvice(
  plans: Plan[],
  current: string | null,
  quota: EmployerQuota | number,
  savedLimit?: number | null,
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
    const max =
      key === "saved_searches" && savedLimit != null
        ? savedLimit
        : active.entitlements[key];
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

/** Both inputs cover the selected plan term. No revenue projection is stored. */
export function hiringReturn(cost: number, hires: string, savings: string) {
  if (
    !Number.isSafeInteger(cost) ||
    cost <= 0 ||
    !/^\d{1,4}$/.test(hires) ||
    !/^\d{1,10}$/.test(savings)
  )
    return null;
  const net = Number(hires) * Number(savings) - cost;
  return { net, roi: Math.round((100 * net) / cost) };
}
