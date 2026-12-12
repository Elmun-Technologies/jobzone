// What a gateway order id can name. `gateway_order` (0085, widened in 0109)
// resolves all three; the merchant callbacks only record which one it was on
// the payment_transactions row they write.
export type OrderKind = "promotion" | "topup" | "subscription";

/** The `payment_transactions.order_kind` for a `gateway_order` row's kind.
 * Anything unrecognized is filed as a promotion order, the original and
 * default kind. */
export function orderKindOf(kind: string | null | undefined): OrderKind {
  return kind === "topup" || kind === "subscription" ? kind : "promotion";
}
