"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";

import { hasSupabase } from "@/lib/data/supabase-env";
import { normalizeAppLocale } from "@/lib/safe-origin";
import { createClient } from "@/lib/supabase/server";

/**
 * Finance actions. All RPCs (0055 / 0069 / 0095) are `is_admin()`-gated
 * SECURITY DEFINER functions called with the user's own cookie client,
 * mirroring `actions/admin/moderation.ts`. In mock mode (no Supabase env)
 * actions are demo no-ops. On RPC failure the admin lands back on the page
 * with ?notice=err.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function backPath(formData: FormData, page: string): string {
  const locale = normalizeAppLocale(field(formData, "locale"));
  return `/${locale}/admin/${page}`;
}

async function runAdminRpc(
  fn: string,
  args: Record<string, unknown>,
  backTo: string,
): Promise<void> {
  if (!hasSupabase()) {
    revalidatePath(backTo);
    return;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    console.error(`${fn} failed`, error);
    redirect(`${backTo}?notice=err`);
  }
  revalidatePath(backTo);
}

const TOPUP_STATUSES = new Set(["completed", "cancelled"]);

export async function setTopupStatus(formData: FormData): Promise<void> {
  const backTo = backPath(formData, "finance");
  const id = field(formData, "id");
  const status = field(formData, "status");
  if (!UUID_RE.test(id) || !TOPUP_STATUSES.has(status)) {
    redirect(`${backTo}?notice=err`);
  }
  await runAdminRpc(
    "admin_set_topup_status",
    { p_id: id, p_status: status },
    backTo,
  );
}

const ORDER_STATUSES = new Set(["paid", "cancelled", "refunded"]);

export async function setOrderStatus(formData: FormData): Promise<void> {
  const backTo = backPath(formData, "orders");
  const id = field(formData, "id");
  const status = field(formData, "status");
  if (!UUID_RE.test(id) || !ORDER_STATUSES.has(status)) {
    redirect(`${backTo}?notice=err`);
  }
  await runAdminRpc(
    "admin_set_order_status",
    { p_id: id, p_status: status, p_reason: field(formData, "reason") || null },
    backTo,
  );
  updateTag("jobs");
}

const CREDIT_KINDS = new Set(["bonus", "refund", "spend", "topup"]);

/**
 * Manual wallet adjustment. Positive amount = credit (bonus / goodwill
 * refund). Negative = debit (write-off / correction). Reason required —
 * the RPC RAISEs without one so the audit row is never empty.
 */
export async function creditWallet(formData: FormData): Promise<void> {
  const backTo = backPath(formData, "finance");
  const companyId = field(formData, "companyId");
  const kind = field(formData, "kind");
  const reason = field(formData, "reason");
  const amount = Number(field(formData, "amountUzs").replace(/\s+/g, ""));
  if (
    !UUID_RE.test(companyId) ||
    !CREDIT_KINDS.has(kind) ||
    !reason ||
    !Number.isFinite(amount) ||
    amount === 0 ||
    Math.trunc(amount) !== amount
  ) {
    redirect(`${backTo}?notice=err`);
  }
  await runAdminRpc(
    "admin_credit_wallet",
    {
      p_company: companyId,
      p_amount_uzs: amount,
      p_kind: kind,
      p_reason: reason,
    },
    backTo,
  );
}

export async function setProductPrice(formData: FormData): Promise<void> {
  const backTo = backPath(formData, "orders");
  const code = field(formData, "code");
  const price = Number(field(formData, "priceUzs").replace(/\s+/g, ""));
  if (
    !code ||
    !Number.isFinite(price) ||
    price < 0 ||
    Math.trunc(price) !== price
  ) {
    redirect(`${backTo}?notice=err`);
  }
  await runAdminRpc(
    "admin_set_product_price",
    {
      p_code: code,
      p_price_uzs: price,
      p_is_active: field(formData, "isActive") !== "0",
    },
    backTo,
  );
  updateTag("pricing");
}
