/**
 * Subscriptions on the web (0109, 0113): the plan shape both the pricing page
 * and the checkout read, which plan features are switched on in the product
 * today, and what a database refusal means for the person. Pure, so the same
 * answers hold in a server component, a server action and a test.
 */

import {
  readEntitlements,
  type Entitlements,
} from "@/lib/admin/subscription-plans";

export type Audience = "seeker" | "employer";

export interface Plan {
  code: string;
  audience: Audience;
  /** 0 is the free plan; a higher rank gives more. */
  rank: number;
  name: string;
  priceUzs: number;
  durationDays: number;
  trialDays: number;
  entitlements: Entitlements;
}

/** A `subscription_plans` row, read defensively. */
export function toPlan(r: Record<string, unknown>): Plan {
  return {
    code: String(r.code ?? ""),
    audience: r.audience === "employer" ? "employer" : "seeker",
    rank: Number(r.rank ?? 0),
    name: String(r.name ?? ""),
    priceUzs: Number(r.price_uzs ?? 0),
    durationDays: Number(r.duration_days ?? 30),
    trialDays: Number(r.trial_days ?? 0),
    entitlements: readEntitlements(r.entitlements),
  };
}

/**
 * The features shown on a plan card, in reading order, per audience. A key
 * must also have a `tariffs.features.<key>` message in every locale.
 */
export const FEATURE_ORDER: Record<Audience, string[]> = {
  seeker: [
    "early_access",
    "premium_collections",
    "instant_alerts",
    "saved_searches",
    "application_priority",
    "resume_priority",
    "resume_views",
    "resume_broadcast",
    "fast_verification",
  ],
  employer: [
    "applicant_filters",
    "screening_autosort",
    "candidate_contacts",
    "candidate_invites",
    "brand_listings",
    "premium_listings",
    "vetted_shortlist",
    "verified_shortlist",
    "premium_employer",
    "analytics",
    "ai_screening",
  ],
};

/**
 * Features the product enforces today. Everything else a plan lists is shown
 * as "coming soon", so nobody pays for something that does not work yet.
 * Grows as each feature ships (both clients read this list's twin).
 */
export const LIVE_FEATURES: ReadonlySet<string> = new Set([
  "early_access",
  "premium_collections",
  "instant_alerts",
  "saved_searches",
  "application_priority",
  "resume_views",
  "resume_priority",
  "resume_broadcast",
  "fast_verification",
  "applicant_filters",
  "screening_autosort",
  "candidate_contacts",
  "candidate_invites",
  "brand_listings",
  "premium_listings",
  "vetted_shortlist",
  "verified_shortlist",
  "premium_employer",
  "analytics",
  "ai_screening",
]);

/**
 * Limits that count everything a person holds at once, not what they use in a
 * month (a saved search stays until it is deleted). The card says "up to 2",
 * not "2 a month".
 */
export const TOTAL_LIMIT_FEATURES: ReadonlySet<string> = new Set([
  "saved_searches",
]);

export type FeatureValue =
  { kind: "on" } | { kind: "unlimited" } | { kind: "limit"; count: number };

export interface PlanFeature {
  key: string;
  value: FeatureValue;
  live: boolean;
}

/** What a plan gives, in order. A flag that is off or a limit of 0 is left out. */
export function planFeatures(plan: Plan): PlanFeature[] {
  const out: PlanFeature[] = [];
  for (const key of FEATURE_ORDER[plan.audience]) {
    const v = plan.entitlements[key];
    let value: FeatureValue | null = null;
    if (v === true) value = { kind: "on" };
    else if (typeof v === "number" && v < 0) value = { kind: "unlimited" };
    else if (typeof v === "number" && v > 0)
      value = { kind: "limit", count: v };
    if (value) out.push({ key, value, live: LIVE_FEATURES.has(key) });
  }
  return out;
}

/**
 * The features this plan adds over the plan one rank below it (a new key, or
 * a larger limit). The card shows these under "everything in <lower plan>".
 */
export function addedFeatures(plan: Plan, lower: Plan | null): PlanFeature[] {
  const all = planFeatures(plan);
  if (!lower) return all;
  const below = new Map(planFeatures(lower).map((f) => [f.key, f.value]));
  return all.filter((f) => {
    const b = below.get(f.key);
    if (!b) return true;
    if (b.kind === "unlimited") return false;
    if (f.value.kind === "unlimited") return true;
    if (f.value.kind === "limit" && b.kind === "limit")
      return f.value.count > b.count;
    return false;
  });
}

/** Plans of one audience, cheapest first. */
export function plansFor(plans: Plan[], audience: Audience): Plan[] {
  return plans
    .filter((p) => p.audience === audience)
    .sort((a, b) => a.rank - b.rank);
}

export const PAY_PROVIDERS = ["payme", "click", "card", "wallet"] as const;
export type PayProvider = (typeof PAY_PROVIDERS)[number];

export function isPayProvider(v: string): v is PayProvider {
  return (PAY_PROVIDERS as readonly string[]).includes(v);
}

/** A plan code as the catalog writes them, before it is sent to the database. */
export function isPlanCode(v: string): boolean {
  return /^[a-z][a-z0-9_]{1,39}$/.test(v);
}

/** What a person may type as a promo code (the database uppercases it). */
export function normalizePromo(v: string): string {
  return v.trim().toUpperCase().replace(/\s+/g, "");
}

export function isPromoShape(v: string): boolean {
  return /^[A-Z0-9_-]{3,32}$/.test(v);
}

export type SubscriptionError =
  | "disabled"
  | "unknownPlan"
  | "wrongAudience"
  | "trialUsed"
  | "noTrial"
  | "insufficientFunds"
  | "notOwner"
  | "promoInvalid"
  | "promoExpired"
  | "promoNotForPlan"
  | "promoUsed"
  | "promoUsedUp"
  | "signedOut"
  | "unknown";

/** A database exception message → the reason the person is shown. */
export function subscriptionErrorOf(
  message: string | null | undefined,
): SubscriptionError {
  const m = message ?? "";
  if (m.includes("subscriptions_disabled")) return "disabled";
  if (m.includes("unknown_plan")) return "unknownPlan";
  if (m.includes("wrong_audience")) return "wrongAudience";
  if (m.includes("trial_used")) return "trialUsed";
  if (m.includes("no_trial")) return "noTrial";
  if (m.includes("insufficient_funds")) return "insufficientFunds";
  if (m.includes("not_owner") || m.includes("company_blocked"))
    return "notOwner";
  if (m.includes("promo_invalid")) return "promoInvalid";
  if (m.includes("promo_expired")) return "promoExpired";
  if (m.includes("promo_not_for_plan")) return "promoNotForPlan";
  if (m.includes("promo_already_used")) return "promoUsed";
  if (m.includes("promo_used_up")) return "promoUsedUp";
  if (m.includes("not_authenticated")) return "signedOut";
  return "unknown";
}

/** The plan the account's role buys from: an employer is an employer. */
export function audienceOfRole(role: string | null | undefined): Audience {
  return role === "employer" ? "employer" : "seeker";
}
