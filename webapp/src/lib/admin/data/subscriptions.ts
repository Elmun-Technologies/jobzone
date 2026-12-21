import "server-only";

import {
  readEntitlements,
  readSubscriptionSettings,
  SUBSCRIPTION_SETTINGS_DEFAULTS,
  type SubscriptionSettings,
} from "../subscription-plans";
import type {
  AdminList,
  AdminPlanRow,
  AdminPromoRow,
  AdminSubscriptionRow,
} from "../types";
import { readQuota, type ScreeningPack } from "@/lib/ai-screening";

import { adminReadClient, pageRange, toPage } from "./shared";

/** platform_settings['ai_screening'] (0121), pre-filled for the admin form. */
export interface AdminAiScreening {
  enabled: boolean;
  pilotMonthly: number;
  packs: ScreeningPack[];
}

export async function getAdminAiScreening(): Promise<AdminAiScreening | null> {
  const client = await adminReadClient();
  if (!client) return null;
  try {
    const { data } = await client
      .from("platform_settings")
      .select("value")
      .eq("key", "ai_screening")
      .maybeSingle();
    const v = (data as { value?: Record<string, unknown> } | null)?.value ?? {};
    return {
      enabled: v.enabled === true,
      pilotMonthly:
        typeof v.pilot_monthly === "number" ? v.pilot_monthly : 0,
      // The same reader the employer's page uses for the packs.
      packs: readQuota({ packs: v.packs }).packs,
    };
  } catch (e) {
    console.error("getAdminAiScreening failed", e);
    return { enabled: false, pilotMonthly: 0, packs: [] };
  }
}

/** The whole plan catalog (eight rows), seeker plans first, cheapest first. */
export async function getAdminPlans(): Promise<AdminPlanRow[] | null> {
  const client = await adminReadClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from("subscription_plans")
      .select(
        "code, audience, rank, name, price_uzs, duration_days, trial_days, entitlements, is_active",
      )
      .order("sort_order", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      return {
        code: String(r.code),
        audience: r.audience === "employer" ? "employer" : "seeker",
        rank: Number(r.rank ?? 0),
        name: String(r.name ?? ""),
        priceUzs: Number(r.price_uzs ?? 0),
        durationDays: Number(r.duration_days ?? 30),
        trialDays: Number(r.trial_days ?? 0),
        entitlements: readEntitlements(r.entitlements),
        isActive: Boolean(r.is_active ?? true),
      };
    });
  } catch (e) {
    console.error("getAdminPlans failed", e);
    return [];
  }
}

/** The switch and its numbers, pre-filled for the form even when off. */
export async function getAdminSubscriptionSettings(): Promise<SubscriptionSettings | null> {
  const client = await adminReadClient();
  if (!client) return null;
  try {
    const { data } = await client
      .from("platform_settings")
      .select("value")
      .eq("key", "subscriptions")
      .maybeSingle();
    return readSubscriptionSettings(
      (data as { value?: unknown } | null)?.value,
    );
  } catch (e) {
    console.error("getAdminSubscriptionSettings failed", e);
    return SUBSCRIPTION_SETTINGS_DEFAULTS;
  }
}

/** Paid, granted and cancelled periods, newest first. */
export async function getAdminSubscriptions(
  page: number,
): Promise<AdminList<AdminSubscriptionRow>> {
  const client = await adminReadClient();
  if (!client) return null;
  try {
    const { from, to } = pageRange(page);
    // Two foreign keys point at profiles (user_id, granted_by), so the embed
    // has to name the one it means.
    const { data, error } = await client
      .from("subscriptions")
      .select(
        "id, plan_code, starts_at, ends_at, source, cancelled_at, " +
          "profiles!subscriptions_user_id_fkey(full_name, phone, email)",
      )
      .order("created_at", { ascending: false })
      .range(from, to);
    if (error) throw error;
    return toPage(
      (data ?? []).map((row) => {
        const r = row as unknown as Record<string, unknown>;
        const who = r.profiles as {
          full_name?: unknown;
          phone?: unknown;
          email?: unknown;
        } | null;
        const contact = who?.phone ?? who?.email;
        return {
          id: String(r.id),
          userName: String(who?.full_name ?? "—"),
          userContact: contact ? String(contact) : null,
          planCode: String(r.plan_code ?? ""),
          startsAt: String(r.starts_at ?? ""),
          endsAt: String(r.ends_at ?? ""),
          source: String(r.source ?? ""),
          cancelledAt: r.cancelled_at ? String(r.cancelled_at) : null,
        };
      }),
    );
  } catch (e) {
    console.error("getAdminSubscriptions failed", e);
    return { rows: [], hasNext: false };
  }
}

/** Every promo code (0114, 0129) with how many paid orders used it, newest first. */
export async function getAdminPromoCodes(): Promise<
  AdminPromoRow[] | "unavailable" | null
> {
  const client = await adminReadClient();
  if (!client) return null;
  try {
    const [codes, used] = await Promise.all([
      client
        .from("promo_codes")
        .select(
          "code, percent_off, audience, plan_code, max_redemptions, valid_until, is_active, is_public, note",
        )
        .order("created_at", { ascending: false })
        .limit(200),
      client
        .from("subscription_orders")
        .select("promo_code")
        .eq("status", "paid")
        .not("promo_code", "is", null)
        .limit(5000),
    ]);
    if (codes.error || !codes.data) return "unavailable";
    const uses = new Map<string, number>();
    for (const row of used.data ?? []) {
      const c = String((row as { promo_code: unknown }).promo_code);
      uses.set(c, (uses.get(c) ?? 0) + 1);
    }
    return codes.data.map((row) => {
      const r = row as Record<string, unknown>;
      const code = String(r.code);
      return {
        code,
        percentOff: Number(r.percent_off ?? 0),
        audience:
          r.audience === "seeker" || r.audience === "employer"
            ? r.audience
            : null,
        planCode: typeof r.plan_code === "string" ? r.plan_code : null,
        maxRedemptions:
          r.max_redemptions == null ? null : Number(r.max_redemptions),
        validUntil: typeof r.valid_until === "string" ? r.valid_until : null,
        isActive: r.is_active === true,
        isPublic: r.is_public === true,
        note: typeof r.note === "string" ? r.note : null,
        uses: uses.get(code) ?? 0,
      };
    });
  } catch {
    return "unavailable";
  }
}
