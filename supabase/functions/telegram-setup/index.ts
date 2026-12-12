// telegram-setup — the admin panel's view of the Yolla bot (web
// /admin/telegram-channels). Opening that page calls this: it connects the
// bot's webhook when needed (ensureTelegramWebhook) and reports the bot's
// name and the webhook's state. `{ "force": true }` sets the webhook again.
//
// Admins only: a verified user JWT with app_metadata.role = 'admin'.
//
// Required secrets: SUPABASE_URL, SUPABASE_ANON_KEY, TELEGRAM_BOT_TOKEN,
//                   SUPABASE_PUBLIC_URL

import { corsHeaders, json } from "../_shared/cors.ts";
import { requireAdmin } from "../_shared/auth.ts";
import { ensureTelegramWebhook, tgCall } from "../_shared/telegram-bot.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const body = await req.json().catch(() => ({}));
  const token = (Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "").trim();
  if (!token) return json({ ok: true, configured: false });

  const me = await tgCall<{ username?: string; first_name?: string }>(token, "getMe");
  if (!me.ok) {
    // A revoked or mistyped token: say so instead of trying the webhook.
    return json({ ok: true, configured: true, tokenValid: false, error: me.description ?? null });
  }
  const state = await ensureTelegramWebhook(body?.force === true);
  const info = state.info;
  return json({
    ok: true,
    configured: true,
    tokenValid: true,
    bot: { username: me.result?.username ?? null, name: me.result?.first_name ?? null },
    webhook: {
      target: state.target,
      url: info?.url ?? null,
      connected: Boolean(state.target && info?.url === state.target),
      changed: state.changed,
      pending: info?.pending_update_count ?? 0,
      lastError: info?.last_error_message ?? null,
      lastErrorAt: info?.last_error_date ? new Date(info.last_error_date * 1000).toISOString() : null,
      error: state.error ?? null,
    },
  });
});
