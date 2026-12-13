"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { gatewayCheckoutUrl } from "@/lib/payments/gateway";
import { normalizeAppLocale, resolveSafeOrigin } from "@/lib/safe-origin";
import {
  isPayProvider,
  isPlanCode,
  isPromoShape,
  normalizePromo,
  subscriptionErrorOf,
  type SubscriptionError,
} from "@/lib/subscriptions";
import { createClient } from "@/lib/supabase/server";

export interface SubscriptionActionState {
  error?: SubscriptionError | "noGateway";
}

function field(formData: FormData, name: string): string {
  return (formData.get(name) ?? "").toString().trim();
}

/** "" when no code was typed, the normalized code, or null when it cannot be one. */
function promoField(formData: FormData): string | null {
  const raw = normalizePromo(field(formData, "promo"));
  if (raw === "") return "";
  return isPromoShape(raw) ? raw : null;
}

/**
 * Buys a plan. The database names the price (`create_subscription_order`,
 * 0113, applies the promo code); the gateway's callback is what opens the
 * period, so this only sends the person to the checkout. An employer may pay
 * from the Hamyon instead (`buy_subscription`), which opens it at once.
 * Payment is only ever Payme, Click or a Visa / Mastercard card.
 */
export async function paySubscription(
  _prev: SubscriptionActionState,
  formData: FormData,
): Promise<SubscriptionActionState> {
  const locale = normalizeAppLocale(field(formData, "locale"));
  const plan = field(formData, "plan");
  const provider = field(formData, "provider");
  const promo = promoField(formData);
  if (!isPlanCode(plan) || !isPayProvider(provider))
    return { error: "unknown" };
  if (promo === null) return { error: "promoInvalid" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "signedOut" };

  const doneUrl = `/${locale}/account/tarif`;

  if (provider === "wallet") {
    const { error } = await supabase.rpc("buy_subscription", {
      p_plan_code: plan,
      p_promo_code: promo || null,
    });
    if (error) return { error: subscriptionErrorOf(error.message) };
    revalidatePath(doneUrl);
    redirect(`${doneUrl}?paid=wallet`);
  }

  const { data, error } = await supabase.rpc("create_subscription_order", {
    p_plan_code: plan,
    p_promo_code: promo || null,
  });
  const row = Array.isArray(data)
    ? (data[0] as { order_id: string; amount_uzs: number } | undefined)
    : undefined;
  if (error || !row) return { error: subscriptionErrorOf(error?.message) };

  const origin = resolveSafeOrigin(await headers());
  const url = await gatewayCheckoutUrl(
    supabase,
    provider,
    { id: row.order_id, amountUzs: Number(row.amount_uzs) },
    `${origin}${doneUrl}?paid=1`,
  );
  if (!url) return { error: "noGateway" };
  redirect(url);
}

/** Starts the plan's free trial (once per person, 0113). */
export async function startTrial(
  _prev: SubscriptionActionState,
  formData: FormData,
): Promise<SubscriptionActionState> {
  const locale = normalizeAppLocale(field(formData, "locale"));
  const plan = field(formData, "plan");
  if (!isPlanCode(plan)) return { error: "unknown" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "signedOut" };

  const { error } = await supabase.rpc("start_subscription_trial", {
    p_plan_code: plan,
  });
  if (error) return { error: subscriptionErrorOf(error.message) };
  revalidatePath(`/${locale}/account/tarif`);
  redirect(`/${locale}/account/tarif?paid=trial`);
}

export interface PromoCheck {
  ok: boolean;
  percentOff?: number;
  amountUzs?: number;
  error?: SubscriptionError;
}

/** What a code does to this plan's price, before paying. */
export async function checkPromo(
  plan: string,
  code: string,
): Promise<PromoCheck> {
  const promo = normalizePromo(code);
  if (!isPlanCode(plan) || !isPromoShape(promo))
    return { ok: false, error: "promoInvalid" };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signedOut" };
  const { data, error } = await supabase.rpc("check_promo_code", {
    p_plan_code: plan,
    p_code: promo,
  });
  const row = Array.isArray(data)
    ? (data[0] as { percent_off: number; amount_uzs: number } | undefined)
    : undefined;
  if (error || !row)
    return { ok: false, error: subscriptionErrorOf(error?.message) };
  return {
    ok: true,
    percentOff: Number(row.percent_off),
    amountUzs: Number(row.amount_uzs),
  };
}
