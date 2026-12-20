// send-sms-hook — Supabase Auth "Send SMS" hook. Supabase's own phone-OTP
// system generates, stores, hashes, rate-limits and verifies the code
// end-to-end; this hook is called once per code and is responsible only for
// *delivering* it — here, via Telegram Gateway (API host gatewayapi.telegram.org,
// dashboard at gateway.telegram.org) instead
// of a traditional SMS provider, so a code is delivered as a Telegram message
// rather than an SMS. The client still calls supabase.auth.signInWithOtp({phone})
// to trigger a code and supabase.auth.verifyOtp({phone, token, type:'sms'}) to
// complete sign-in — Supabase mints the session itself; nothing here does.
//
// Configure in the Supabase Dashboard: Authentication -> Hooks -> Send SMS hook
// -> point it at this function's URL. Supabase then generates a signing secret
// (shown once, formatted like "v1,whsec_xxx") — set it as SEND_SMS_HOOK_SECRET.
// Required secrets: SEND_SMS_HOOK_SECRET, and the Telegram Gateway token (from
// https://gateway.telegram.org — a separate product from a regular bot token),
// entered in the admin panel's Integratsiyalar page (0127) or, as a fallback,
// the TELEGRAM_GATEWAY_TOKEN env var. SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
// let it read the panel.
//
// Payload verification follows the Standard Webhooks spec (the same scheme
// Supabase's other auth hooks use): headers webhook-id / webhook-timestamp /
// webhook-signature, HMAC-SHA256 over "<id>.<timestamp>.<raw body>".
//
// NOTE: the exact Telegram Gateway request/response field names below are
// implemented from the documented API (https://core.telegram.org/gateway/api)
// but have not been exercised against a live account from this environment —
// re-verify field names against the live docs before relying on this in
// production, and adjust if Telegram's response shape differs.

import { integrationKey } from "../_shared/integrations.ts";
import { verifyStandardWebhook } from "../_shared/standard-webhooks.ts";

interface HookPayload {
  user?: { phone?: string };
  sms?: { otp?: string };
}

/** Verifies the Standard-Webhooks HMAC signature Supabase attaches to the call. */
function verifySignature(req: Request, rawBody: string): Promise<boolean> {
  return verifyStandardWebhook(
    req.headers,
    rawBody,
    Deno.env.get("SEND_SMS_HOOK_SECRET"),
  );
}

function hookError(httpCode: number, message: string) {
  return new Response(JSON.stringify({ error: { http_code: httpCode, message } }), {
    status: 200, // Auth hooks report failure in the body, not the HTTP status.
    headers: { "Content-Type": "application/json" },
  });
}

async function sendViaTelegramGateway(
  phone: string,
  code: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  // Admin panel (Integratsiyalar) first, TELEGRAM_GATEWAY_TOKEN as fallback.
  const token = await integrationKey("telegram_gateway_token");
  if (!token) {
    console.error(
      "send-sms-hook: the Telegram Gateway token is not set (admin Integratsiyalar or TELEGRAM_GATEWAY_TOKEN) — no code can be delivered",
    );
    return { ok: false, message: "Telegram Gateway is not configured" };
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  const ability = await fetch("https://gatewayapi.telegram.org/checkSendAbility", {
    method: "POST",
    headers,
    body: JSON.stringify({ phone_number: phone }),
  }).then((r) => r.json()).catch(() => null);
  if (!ability?.ok) {
    // The usual causes, in order: the Gateway account has no balance or isn't
    // approved yet; the token is wrong; or this number simply has no Telegram
    // account (Gateway can only reach numbers registered with Telegram).
    console.error(
      "send-sms-hook: checkSendAbility failed",
      JSON.stringify(ability),
    );
    return {
      ok: false,
      message: ability?.error ?? "Telegram Gateway declined this number",
    };
  }

  const send = await fetch("https://gatewayapi.telegram.org/sendVerificationMessage", {
    method: "POST",
    headers,
    body: JSON.stringify({
      phone_number: phone,
      request_id: ability.result?.request_id,
      code, // Reuse Supabase's own OTP so verifyOtp() checks against it, not a
      // second code Telegram would otherwise generate itself.
    }),
  }).then((r) => r.json()).catch(() => null);
  if (!send?.ok) {
    console.error(
      "send-sms-hook: sendVerificationMessage failed",
      JSON.stringify(send),
    );
    return { ok: false, message: send?.error ?? "Telegram Gateway send failed" };
  }
  console.log("send-sms-hook: code delivered via Telegram Gateway");
  return { ok: true };
}

Deno.serve(async (req) => {
  const rawBody = await req.text();

  if (!(await verifySignature(req, rawBody))) {
    console.error(
      Deno.env.get("SEND_SMS_HOOK_SECRET")
        ? "send-sms-hook: signature mismatch — SEND_SMS_HOOK_SECRET does not match the secret Supabase generated for this hook"
        : "send-sms-hook: SEND_SMS_HOOK_SECRET is not set — every hook call is rejected",
    );
    return hookError(401, "invalid webhook signature");
  }

  let payload: HookPayload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return hookError(400, "invalid payload");
  }

  const phone = payload.user?.phone;
  const otp = payload.sms?.otp;
  if (!phone || !otp) {
    return hookError(400, "missing phone or otp in payload");
  }

  const result = await sendViaTelegramGateway(`+${phone}`, otp);
  if (!result.ok) return hookError(500, result.message);

  return new Response(JSON.stringify({}), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
