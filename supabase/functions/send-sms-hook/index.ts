// Supabase Send SMS hook. See docs/auth-release.md before enabling.
// Supabase owns code generation, lifetime, verification and sessions.
import { deliver } from "./delivery.ts";
import { integrationKey, serviceRpc } from "../_shared/integrations.ts";
import { verifyStandardWebhook } from "../_shared/standard-webhooks.ts";

interface HookPayload {
  user?: { id?: string; phone?: string; new_phone?: string };
  sms?: { otp?: string; phone?: string };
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
  return new Response(
    JSON.stringify({ error: { http_code: httpCode, message } }),
    {
      status: 200, // Auth hooks report failure in the body, not the HTTP status.
      headers: { "Content-Type": "application/json" },
    },
  );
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

  // GoTrue sets sms.phone to the actual challenge destination. user.phone
  // may be absent or still point to the old number during phone_change.
  // Legacy payloads cannot disambiguate a pending change from sign-in.
  const phone = payload.sms?.phone ??
    (payload.user?.new_phone ? undefined : payload.user?.phone);
  const otp = payload.sms?.otp;
  if (!phone || !otp) {
    return hookError(400, "missing phone or otp in payload");
  }

  const id = payload.user?.id;
  if (!id || typeof phone !== "string" || typeof otp !== "string") {
    return hookError(400, "invalid payload");
  }
  const [route, telegram] = await Promise.all([
    serviceRpc("reserve_otp_delivery", { p_user: id }),
    integrationKey("telegram_gateway_token"),
  ]);
  if (route === "blocked") {
    return hookError(429, "Please wait before requesting another code");
  }
  const result = await deliver(
    phone.startsWith("+") ? phone : "+" + phone,
    otp,
    route,
    {
      telegram,
      token: Deno.env.get("ESKIZ_TOKEN"),
      sender: Deno.env.get("ESKIZ_SENDER"),
      template: Deno.env.get("ESKIZ_OTP_TEMPLATE"),
    },
  );
  if (!result) return hookError(503, "Code delivery unavailable");
  console.log("OTP request accepted by provider", result);
  return new Response("{}", {
    headers: { "Content-Type": "application/json" },
  });
});
