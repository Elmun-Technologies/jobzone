// telegram-webhook — links a Telegram chat to a Yolla profile via a
// `/start <token>` handshake, then confirms in-chat.
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN,
//                    TELEGRAM_WEBHOOK_SECRET

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireTelegramSecret } from "../_shared/auth.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  const denied = requireTelegramSecret(req);
  if (denied) return denied;

  const update = await req.json().catch(() => ({}));
  const msg = update?.message;
  const text: string = typeof msg?.text === "string" ? msg.text.trim() : "";
  const chatId = msg?.chat?.id;
  if (!chatId || !text.startsWith("/start")) return json({ ok: true });

  const token = text.split(/\s+/)[1]?.trim() ?? "";
  if (!token || token.length > 64) return json({ ok: true });

  const supa = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Atomically consume the unexpired one-time token and bind (or re-bind)
  // `telegram_chat_id` without failing on stale links from a prior profile.
  const { data: linked, error } = await supa.rpc("complete_telegram_link", {
    p_token: token,
    p_chat_id: String(chatId),
    p_username: typeof msg?.chat?.username === "string" ? msg.chat.username : null,
  });

  if (error || linked !== true) {
    return json({ ok: true });
  }

  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (botToken) {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: "✅ Yollla ulandi! Endi vakansiya va arizalar bo'yicha bildirishnomalar shu yerga keladi.",
      }),
    }).catch(() => {});
  }
  return json({ ok: true });
});
