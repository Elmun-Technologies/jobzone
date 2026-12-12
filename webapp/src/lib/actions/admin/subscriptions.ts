"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { adminReadClient } from "@/lib/admin/data/shared";
import {
  parseEntitlements,
  subscriptionSettingsValue,
} from "@/lib/admin/subscription-plans";
import { hasSupabase } from "@/lib/data/supabase-env";
import { normalizeAppLocale } from "@/lib/safe-origin";
import { createClient } from "@/lib/supabase/server";

/**
 * Subscription admin actions (0109). Every write is an `is_admin()`-gated
 * SECURITY DEFINER RPC called with the admin's own cookie client, like
 * `actions/admin/finance.ts`; each RPC writes its own audit row. On failure
 * the admin lands back on the page with ?notice=err.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAN_CODE_RE = /^(seeker|employer)_[a-z]{2,20}$/;

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function backPath(formData: FormData): string {
  const locale = normalizeAppLocale(field(formData, "locale"));
  return `/${locale}/admin/subscriptions`;
}

/** A whole, non-negative number typed with or without grouping spaces. */
function wholeNumber(raw: string): number | null {
  const n = Number(raw.replace(/\s+/g, ""));
  return raw !== "" && Number.isFinite(n) && n >= 0 && Math.trunc(n) === n
    ? n
    : null;
}

async function runRpc(
  fn: string,
  args: Record<string, unknown>,
  backTo: string,
  notice: string,
): Promise<never> {
  if (!hasSupabase()) redirect(`${backTo}?notice=${notice}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    console.error(`${fn} failed`, error);
    redirect(`${backTo}?notice=err`);
  }
  revalidatePath(backTo);
  redirect(`${backTo}?notice=${notice}`);
}

export async function setSubscriptionSettings(
  formData: FormData,
): Promise<void> {
  const backTo = backPath(formData);
  const premiumSalaryUzs = wholeNumber(field(formData, "premiumSalaryUzs"));
  const earlyAccessHours = wholeNumber(field(formData, "earlyAccessHours"));
  const usdUzs = wholeNumber(field(formData, "usdUzs"));
  if (
    premiumSalaryUzs === null ||
    earlyAccessHours === null ||
    earlyAccessHours > 24 * 30 ||
    usdUzs === null ||
    usdUzs === 0
  ) {
    redirect(`${backTo}?notice=err`);
  }
  await runRpc(
    "admin_set_setting",
    {
      p_key: "subscriptions",
      p_value: subscriptionSettingsValue({
        enabled: field(formData, "enabled") === "1",
        premiumSalaryUzs,
        earlyAccessHours,
        usdUzs,
      }),
    },
    backTo,
    "saved",
  );
}

/**
 * Price, on/off and what the plan gives. The free plan's form sends no price
 * and no switch (`paid` is absent), so both stay as they are; the table's own
 * checks refuse a priced or switched-off free plan whatever a form sends.
 */
export async function setPlan(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const code = field(formData, "code");
  const paid = field(formData, "paid") === "1";
  const price = paid ? wholeNumber(field(formData, "priceUzs")) : null;
  const entitlements = parseEntitlements(field(formData, "entitlements"));
  if (!PLAN_CODE_RE.test(code) || !entitlements || (paid && !price)) {
    redirect(`${backTo}?notice=err`);
  }
  await runRpc(
    "admin_set_plan",
    {
      p_code: code,
      p_price_uzs: price,
      p_is_active: paid ? field(formData, "isActive") === "1" : null,
      p_entitlements: entitlements,
    },
    backTo,
    "saved",
  );
}

/**
 * Give a plan without a payment. The admin types the phone or email they see
 * in the users list; it must name exactly one account.
 */
export async function grantSubscription(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const contact = field(formData, "contact");
  const planCode = field(formData, "planCode");
  const reason = field(formData, "reason").slice(0, 200);
  const days = wholeNumber(field(formData, "days"));
  if (
    !contact ||
    !PLAN_CODE_RE.test(planCode) ||
    !reason ||
    days === null ||
    days < 1 ||
    days > 366
  ) {
    redirect(`${backTo}?notice=err`);
  }
  if (!hasSupabase()) redirect(`${backTo}?notice=granted`);

  const reader = await adminReadClient();
  if (!reader) redirect(`${backTo}?notice=err`);
  const column = contact.includes("@") ? "email" : "phone";
  const { data, error } = await reader
    .from("profiles")
    .select("id")
    .eq(column, contact)
    .limit(2);
  if (error) {
    console.error("grantSubscription lookup failed", error);
    redirect(`${backTo}?notice=err`);
  }
  if (!data || data.length !== 1) redirect(`${backTo}?notice=nouser`);

  await runRpc(
    "admin_grant_subscription",
    {
      p_user: String((data[0] as { id: unknown }).id),
      p_plan_code: planCode,
      p_days: days,
      p_reason: reason,
    },
    backTo,
    "granted",
  );
}

export async function revokeSubscription(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const id = field(formData, "id");
  const reason = field(formData, "reason").slice(0, 200);
  if (!UUID_RE.test(id) || !reason) redirect(`${backTo}?notice=err`);
  await runRpc(
    "admin_revoke_subscription",
    { p_id: id, p_reason: reason },
    backTo,
    "saved",
  );
}
