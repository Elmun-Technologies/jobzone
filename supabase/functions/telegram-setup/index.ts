// telegram-setup — the admin panel's view of the Yolla bot (web
// /admin/telegram-channels). Opening that page calls this: it connects the
// bot's webhook when needed (ensureTelegramWebhook) and reports the bot's
// name and the webhook's state. `{ "force": true }` sets the webhook again.
//
// Admins only: a verified user JWT with app_metadata.role = 'admin'.
//
// The bot token is the one saved in the admin panel (Integratsiyalar), else
// TELEGRAM_BOT_TOKEN.
//
// Required secrets: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_PUBLIC_URL

import { corsHeaders, json } from "../_shared/cors.ts";
import { requireAdmin } from "../_shared/auth.ts";
import { ensureTelegramWebhook, telegramBotToken, tgCall } from "../_shared/telegram-bot.ts";
import { forgetIntegrationKeys } from "../_shared/integrations.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const body = await req.json().catch(() => ({}));
  // `force` follows a token change in the panel: use the saved one at once.
  if (body?.force === true) forgetIntegrationKeys();
  const token = (await telegramBotToken()) ?? "";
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
