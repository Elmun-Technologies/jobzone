import { addedFeatures, planFeatures, type Plan } from "./subscriptions";
import type { PlanOffer } from "./data/plan-offers";

/** Price per day is a comparison aid. Checkout always charges the term. */
export function priceView(plan: Plan, offer?: PlanOffer) {
  const amount =
    offer?.listPrice === plan.priceUzs && offer.planCode === plan.code
      ? offer.amount
      : plan.priceUzs;
  return { amount, daily: Math.round(amount / Math.max(1, plan.durationDays)) };
}

// Recommend the lowest qualifying tier rather than assuming fixed plan names
// or quotas. The catalog is ordered by rank, including free and custom plans.
export function matchingPlan(plans: Plan[], feature: string, count = 1) {
  if (!feature) return plans[0];
  return plans.find((p) =>
    planFeatures(p).some(
      (f) =>
        f.live &&
        f.key === feature &&
        (f.value.kind !== "limit" || f.value.count >= count),
    ),
  );
}

export function nextUpgrade(plans: Plan[], current?: Plan) {
  const existing = current ?? plans.find((p) => p.rank === 0);
  return plans.find(
    (p) =>
      p.rank > (existing?.rank ?? 0) &&
      addedFeatures(p, existing ?? null).some((f) => f.live),
  );
}

export function countdown(until: string, now: number) {
  const seconds = Math.max(0, Math.ceil((Date.parse(until) - now) / 1000));
  return {
    days: Math.floor(seconds / 86400),
    hours: Math.floor(seconds / 3600) % 24,
    minutes: Math.floor(seconds / 60) % 60,
    seconds: seconds % 60,
  };
}
