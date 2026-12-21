import "server-only";

import { unstable_cache } from "next/cache";
import { cache } from "react";

import {
  readEntitlements,
  readSubscriptionSettings,
  SUBSCRIPTION_SETTINGS_DEFAULTS,
  type Entitlements,
  type SubscriptionSettings,
} from "@/lib/admin/subscription-plans";
import { createClient, createPublicClient } from "@/lib/supabase/server";
import { toPlan, type Plan } from "@/lib/subscriptions";

import { hasSupabase } from "./supabase-env";

/** Admin price edits flush this tag (`updateTag("subscription-plans")`). */
export const PLANS_TAG = "subscription-plans";

const _getPlans = unstable_cache(
  async (): Promise<Plan[]> => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("subscription_plans")
      .select(
        "code, audience, rank, name, price_uzs, duration_days, trial_days, entitlements",
      )
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) => toPlan(r as Record<string, unknown>));
  },
  ["subscription-plans"],
  { tags: [PLANS_TAG], revalidate: 300 },
);

// AI screening has a separate launch switch. A stored quota by itself
// doesn't mean an employer can use it yet.
const screeningAvailable = cache(async () => {
  try {
    const { data } = await createPublicClient().rpc("ai_screening_enabled");
    return data === true;
  } catch {
    return false;
  }
});

/** The public price list (every active plan, free plans included). */
export async function getPlans(): Promise<Plan[]> {
  if (!hasSupabase()) return [];
  try {
    const [plans, aiEnabled] = await Promise.all([
      _getPlans(),
      screeningAvailable(),
    ]);
    if (aiEnabled) return plans;
    return plans.map((plan) => {
      if (!plan.entitlements.ai_screening) return plan;
      const entitlements = { ...plan.entitlements };
      delete entitlements.ai_screening;
      return { ...plan, entitlements };
    });
  } catch (e) {
    console.error("getPlans failed", e);
    return [];
  }
}

/** The switch and its numbers (world-readable `platform_settings`). */
export const getSubscriptionSettings = cache(
  async (): Promise<SubscriptionSettings> => {
    if (!hasSupabase()) return SUBSCRIPTION_SETTINGS_DEFAULTS;
    try {
      const supabase = createPublicClient();
      const { data } = await supabase
        .from("platform_settings")
        .select("value")
        .eq("key", "subscriptions")
        .maybeSingle();
      return readSubscriptionSettings(
        (data as { value?: unknown } | null)?.value,
      );
    } catch (e) {
      console.error("getSubscriptionSettings failed", e);
      return SUBSCRIPTION_SETTINGS_DEFAULTS;
    }
  },
);

export interface MySubscription {
  planCode: string;
  audience: "seeker" | "employer";
  rank: number;
  name: string;
  entitlements: Entitlements;
  /** End of everything already paid for on this plan; null on the free plan. */
  endsAt: string | null;
  enabled: boolean;
  trialAvailable: boolean;
}

/** The signed-in person's plan card, or null for a guest. */
export const getMySubscription = cache(
  async (): Promise<MySubscription | null> => {
    if (!hasSupabase()) return null;
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return null;
      const [{ data, error }, trial] = await Promise.all([
        supabase.rpc("my_subscription"),
        supabase.rpc("my_trial_available"),
      ]);
      if (error) throw error;
      const r = (Array.isArray(data) ? data[0] : data) as
        Record<string, unknown> | undefined;
      if (!r) return null;
      return {
        planCode: String(r.plan_code ?? ""),
        audience: r.audience === "employer" ? "employer" : "seeker",
        rank: Number(r.rank ?? 0),
        name: String(r.name ?? ""),
        entitlements: readEntitlements(r.entitlements),
        endsAt: typeof r.ends_at === "string" ? r.ends_at : null,
        enabled: r.enabled === true,
        trialAvailable: trial.data === true,
      };
    } catch (e) {
      console.error("getMySubscription failed", e);
      return null;
    }
  },
);

export interface MySubscriptionOrder {
  id: string;
  planCode: string;
  amountUzs: number;
  listPriceUzs: number | null;
  promoCode: string | null;
  status: "pending" | "paid" | "cancelled" | "refunded";
  via: string | null;
  createdAt: string;
  paidAt: string | null;
}

export interface MySubscriptionPeriod {
  id: string;
  planCode: string;
  startsAt: string;
  endsAt: string;
  source: string;
  cancelledAt: string | null;
}

/** The person's own orders and periods, newest first (RLS: owner only). */
export async function getMySubscriptionHistory(): Promise<{
  orders: MySubscriptionOrder[];
  periods: MySubscriptionPeriod[];
}> {
  const empty = { orders: [], periods: [] };
  if (!hasSupabase()) return empty;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return empty;
    const [orders, periods] = await Promise.all([
      supabase
        .from("subscription_orders")
        .select(
          "id, plan_code, amount_uzs, list_price_uzs, promo_code, status, external_ref, created_at, paid_at",
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("subscriptions")
        .select("id, plan_code, starts_at, ends_at, source, cancelled_at")
        .eq("user_id", user.id)
        .order("starts_at", { ascending: false })
        .limit(20),
    ]);
    if (orders.error) throw orders.error;
    if (periods.error) throw periods.error;
    return {
      orders: (orders.data ?? []).map((row) => {
        const r = row as Record<string, unknown>;
        const status = String(r.status ?? "pending");
        return {
          id: String(r.id),
          planCode: String(r.plan_code ?? ""),
          amountUzs: Number(r.amount_uzs ?? 0),
          listPriceUzs:
            r.list_price_uzs == null ? null : Number(r.list_price_uzs),
          promoCode: typeof r.promo_code === "string" ? r.promo_code : null,
          status:
            status === "paid" || status === "cancelled" || status === "refunded"
              ? status
              : "pending",
          via: typeof r.external_ref === "string" ? r.external_ref : null,
          createdAt: String(r.created_at),
          paidAt: typeof r.paid_at === "string" ? r.paid_at : null,
        };
      }),
      periods: (periods.data ?? []).map((row) => {
        const r = row as Record<string, unknown>;
        return {
          id: String(r.id),
          planCode: String(r.plan_code ?? ""),
          startsAt: String(r.starts_at),
          endsAt: String(r.ends_at),
          source: String(r.source ?? ""),
          cancelledAt:
            typeof r.cancelled_at === "string" ? r.cancelled_at : null,
        };
      }),
    };
  } catch (e) {
    console.error("getMySubscriptionHistory failed", e);
    return empty;
  }
}
