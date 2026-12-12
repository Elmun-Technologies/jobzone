// rahmat-merchant — Rahmat (Multicard) callback endpoint for direct
// pay-per-listing. Multicard posts here after a payer completes the payment on
// Rahmat's hosted checkout page (built via the sibling `rahmat-invoice` fn).
// On a verified successful callback we settle the order it names — a
// promotion/listing order flips to `paid`, a wallet top-up to `completed` —
// which fires the DB trigger `apply_promotion` (migration 0063) that publishes
// the draft vacancy and stamps its tier. Idempotency lives in
// `payment_transactions` (migration 0064) keyed by Multicard's payment uuid;
// the 'rahmat' provider is enabled by migration 0065.
//
// Auth: Multicard sends no JWT — the callback signature is the gate. Two
// schemes are supported (select via RAHMAT_CALLBACK_SCHEME env, default
// 'webhooks' — the Mesh Webhooks scheme):
//   'webhooks': sha1(uuid + invoice_id + amount + secret)
//   'success' : md5(store_id + invoice_id + amount + secret)
// Both are compared constant-time. A missing or wrong signature returns 401
// and never touches the DB. Amount is re-validated against the CATALOG price
// (a tampered callback can never over/under-charge).
//
// Secrets (fail closed until all are set):
//   RAHMAT_SECRET            merchant secret (signature key)
//   RAHMAT_STORE_ID          store id (only used by the 'success' scheme)
//   RAHMAT_CALLBACK_SCHEME   'webhooks' (default) | 'success'
//   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY   service-role DB writes
//
// verify_jwt = false in supabase/config.toml — Multicard sends no user JWT.
// The pair endpoint that creates invoices (which DOES require a user JWT) is
// `rahmat-invoice`.

import { createClient } from "jsr:@supabase/supabase-js@2";

import { corsHeaders, json } from "../_shared/cors.ts";
import { timingSafeEqual } from "../_shared/auth.ts";
import { rahmatSign, type CallbackScheme } from "./sign.ts";
import { orderKindOf } from "../_shared/order-kind.ts";

function serviceClient(url: string, serviceKey: string) {
  return createClient(url, serviceKey);
}

// The client as serviceClient() builds it. `ReturnType<typeof createClient>`
// resolves createClient's generics to their bare defaults (a `never` schema),
// which made every .from()/.rpc() on it a type error under `deno check`.
type Supa = ReturnType<typeof serviceClient>;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  const env = readEnv();
  if ("error" in env) return json({ ok: false, error: env.error }, 501);

  try {
    return await handleCallback(req, env);
  } catch (e) {
    console.error("rahmat-merchant error", e);
    return json({ ok: false, error: "internal_error" }, 500);
  }
});

async function handleCallback(req: Request, env: Env): Promise<Response> {
  // Multicard may post form-encoded or JSON depending on how the store is set
  // up; accept both.
  const ctype = req.headers.get("content-type") ?? "";
  const payload: Record<string, string> = {};
  if (ctype.includes("application/json")) {
    const j = await req.json().catch(() => ({})) as Record<string, unknown>;
    for (const [k, v] of Object.entries(j)) payload[k] = String(v ?? "");
  } else {
    const form = await req.formData().catch(() => null);
    if (form) for (const [k, v] of form.entries()) payload[k] = String(v ?? "");
  }

  const invoiceId = payload.invoice_id ?? payload.order_id ?? "";
  const uuid = payload.uuid ?? payload.payment_id ?? "";
  const amount = payload.amount ?? "";
  const gotSign = (payload.sign ?? payload.signature ?? "").toLowerCase();
  const status = (payload.status ?? "").toLowerCase();
  if (!invoiceId || !uuid || !amount || !gotSign) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }

  const expected = await rahmatSign({
    scheme: env.callbackScheme,
    uuid,
    invoiceId,
    amount,
    secret: env.secret,
    storeId: env.storeId,
  });
  if (!timingSafeEqual(expected, gotSign)) {
    return json({ ok: false, error: "bad_signature" }, 401);
  }

  const supa = serviceClient(env.supabaseUrl, env.supabaseServiceKey);
  const order = await resolveOrder(supa, invoiceId);
  if ("error" in order) return json({ ok: false, error: order.error }, 400);
  if (Math.round(order.expectedUzs * 100) !== Number(amount)) {
    return json({ ok: false, error: "amount_mismatch" }, 400);
  }

  const existing = await supa
    .from("payment_transactions")
    .select("id, state")
    .eq("provider", "rahmat")
    .eq("provider_txn_id", uuid)
    .maybeSingle();

  let txnId: string;
  if (existing.data) {
    if (existing.data.state === 2) return json({ ok: true, idempotent: true });
    txnId = existing.data.id as string;
  } else {
    // Defensive create — if we somehow get the callback before rahmat-invoice
    // recorded the txn, we still capture it instead of losing the payment.
    const ins = await supa
      .from("payment_transactions")
      .insert({
        provider: "rahmat",
        provider_txn_id: uuid,
        order_id: order.orderId,
        order_kind: order.orderKind,
        amount_uzs: order.expectedUzs,
        state: 1,
        create_time: Date.now(),
      })
      .select("id")
      .single();
    if (ins.error || !ins.data) throw ins.error ?? new Error("txn insert failed");
    txnId = ins.data.id as string;
  }

  // Anything other than 'success'/'ok'/'paid' or an empty status is treated as
  // a cancellation. Multicard sometimes omits the field on the happy path.
  const isSuccess = status === "" || status === "success" || status === "ok" || status === "paid";
  if (!isSuccess) {
    const { error: updErr } = await supa
      .from("payment_transactions")
      .update({ state: -1, cancel_time: Date.now() })
      .eq("id", txnId);
    if (updErr) throw updErr;
    const { error: settleErr } = await supa.rpc("gateway_settle_order", {
      p_order_id: order.orderId,
      p_status: "cancelled",
      p_external_ref: uuid,
    });
    if (settleErr) throw settleErr;
    return json({ ok: true, status: "cancelled" });
  }

  const { error: settleErr } = await supa.rpc("gateway_settle_order", {
    p_order_id: order.orderId,
    p_status: "paid",
    p_external_ref: uuid,
  });
  if (settleErr) throw settleErr;
  const { error: updErr } = await supa
    .from("payment_transactions")
    .update({ state: 2, perform_time: Date.now() })
    .eq("id", txnId);
  if (updErr) throw updErr;

  return json({ ok: true, status: "paid" });
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `gateway_order` (0085, 0109) resolves every kind of order we sell — a
 * promotion/listing order (charged at the catalog price), a wallet top-up
 * (charged at its server-bounded amount) or a subscription order (charged at
 * the plan price it was made at) — so this callback settles all three. */
async function resolveOrder(
  supa: Supa,
  orderId: string,
): Promise<
  { orderId: string; orderKind: string; expectedUzs: number } | { error: string }
> {
  const trimmed = orderId.trim();
  if (!UUID_RE.test(trimmed)) return { error: "order_not_found" };
  const { data } = await supa.rpc("gateway_order", { p_order_id: trimmed });
  const order = (Array.isArray(data) ? data[0] : data) as
    | { order_id: string; kind: string; amount_uzs: number; status: string }
    | null
    | undefined;
  if (!order) return { error: "order_not_found" };
  const expectedUzs = Number(order.amount_uzs ?? 0);
  if (!(expectedUzs > 0)) return { error: "no_price" };
  return {
    orderId: order.order_id,
    orderKind: orderKindOf(order.kind),
    expectedUzs,
  };
}

interface Env {
  secret: string;
  storeId: string;
  callbackScheme: CallbackScheme;
  supabaseUrl: string;
  supabaseServiceKey: string;
}

function readEnv(): Env | { error: string } {
  const secret = Deno.env.get("RAHMAT_SECRET") ?? "";
  const storeId = Deno.env.get("RAHMAT_STORE_ID") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!secret || !storeId || !supabaseUrl || !supabaseServiceKey) {
    return { error: "not_configured" };
  }
  const schemeRaw = (Deno.env.get("RAHMAT_CALLBACK_SCHEME") ?? "webhooks").toLowerCase();
  const callbackScheme: CallbackScheme = schemeRaw === "success" ? "success" : "webhooks";
  return { secret, storeId, callbackScheme, supabaseUrl, supabaseServiceKey };
}
