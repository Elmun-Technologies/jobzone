import "server-only";

import {
  readEntitlements,
  readSubscriptionSettings,
  SUBSCRIPTION_SETTINGS_DEFAULTS,
  type SubscriptionSettings,
} from "../subscription-plans";
import type { AdminList, AdminPlanRow, AdminSubscriptionRow } from "../types";
import { adminReadClient, pageRange, toPage } from "./shared";

/** The whole plan catalog (eight rows), seeker plans first, cheapest first. */
export async function getAdminPlans(): Promise<AdminPlanRow[] | null> {
  const client = await adminReadClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from("subscription_plans")
      .select(
        "code, audience, rank, name, price_uzs, duration_days, entitlements, is_active",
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
