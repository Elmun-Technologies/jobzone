import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { clickCheckoutUrl, paymeCheckoutUrl } from "./checkout-url";

/** The checkouts a gateway order can be sent to. "card" is Visa / Mastercard
 * through the Rahmat (Multicard) hosted page. */
export type GatewayProvider = "payme" | "click" | "card";

/**
 * The URL that charges one gateway order (`gateway_order` resolves its kind
 * and price server-side), or null when this provider is not configured on
 * this deployment. Merchant ids are public; the secrets that verify the
 * callback live in the edge functions.
 */
export async function gatewayCheckoutUrl(
  supabase: SupabaseClient,
  provider: GatewayProvider,
  order: { id: string; amountUzs: number },
  returnUrl: string,
): Promise<string | null> {
  if (provider === "payme") {
    const merchantId = process.env.NEXT_PUBLIC_PAYME_MERCHANT_ID;
    return merchantId
      ? paymeCheckoutUrl({
          merchantId,
          orderId: order.id,
          amountUzs: order.amountUzs,
          returnUrl,
        })
      : null;
  }
  if (provider === "click") {
    const serviceId = process.env.NEXT_PUBLIC_CLICK_SERVICE_ID;
    const merchantId = process.env.NEXT_PUBLIC_CLICK_MERCHANT_ID;
    return serviceId && merchantId
      ? clickCheckoutUrl({
          serviceId,
          merchantId,
          orderId: order.id,
          amountUzs: order.amountUzs,
          returnUrl,
        })
      : null;
  }
  if (process.env.NEXT_PUBLIC_RAHMAT_ENABLED !== "1") return null;
  const { data, error } = await supabase.functions.invoke<{
    ok: boolean;
    checkout_url?: string;
  }>("rahmat-invoice", { body: { order_id: order.id, return_url: returnUrl } });
  return !error && data?.ok && data.checkout_url ? data.checkout_url : null;
}

/** Which checkouts this deployment can open (public env, safe on the client). */
export function availableProviders(): GatewayProvider[] {
  const out: GatewayProvider[] = [];
  if (process.env.NEXT_PUBLIC_PAYME_MERCHANT_ID) out.push("payme");
  if (
    process.env.NEXT_PUBLIC_CLICK_SERVICE_ID &&
    process.env.NEXT_PUBLIC_CLICK_MERCHANT_ID
  )
    out.push("click");
  if (process.env.NEXT_PUBLIC_RAHMAT_ENABLED === "1") out.push("card");
  return out;
}
