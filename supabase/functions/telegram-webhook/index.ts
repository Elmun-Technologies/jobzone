// telegram-webhook — every update Telegram sends the Yolla bot.
//
//   message "/start <token>"  links a Telegram chat to a Yolla profile, then
//                             confirms in-chat;
//   my_chat_member (channel)  the bot was made an admin of a channel, lost a
//                             right or was removed: `telegram_channel_seen()`
//                             (0108) files the channel for the admin panel as
//                             pending, or switches off the rows of a channel
//                             the bot can no longer post to.
//
// Telegram is pointed here by ensureTelegramWebhook() (_shared/telegram-bot.ts)
// from the hourly digest and the admin panel; nobody runs setWebhook by hand.
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN
// Optional: TELEGRAM_WEBHOOK_SECRET (derived from the bot token when unset)

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireTelegramSecret } from "../_shared/auth.ts";
import { telegramBotToken, tgCall } from "../_shared/telegram-bot.ts";

function client(): SupabaseClient {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
}

// deno-lint-ignore no-explicit-any
async function onChannelMember(update: any): Promise<void> {
  const chat = update?.chat;
  const member = update?.new_chat_member;
  if (chat?.type !== "channel" || !member?.status) return;

  const { data: result } = await client().rpc("telegram_channel_seen", {
    p_chat_id: String(chat.id),
    p_title: typeof chat.title === "string" ? chat.title : null,
    p_username: typeof chat.username === "string" ? chat.username : null,
    p_status: String(member.status),
    p_can_post: member.can_post_messages === true,
  });

  // Tell whoever added the bot what happens next. The bot can write to them
  // only if they have started it once; otherwise this fails quietly.
  const token = await telegramBotToken();
  const fromId = update?.from?.id;
  if (result !== "registered" || !token || !fromId) return;
  const title = typeof chat.title === "string" ? chat.title : "";
  await tgCall(token, "sendMessage", {
    chat_id: fromId,
    text:
      `✅ «${title}» Yollla kanallar tarmogʻiga qoʻshildi. Administrator soha va viloyatni ` +
      `tanlagach, vakansiyalar shu kanalga avtomatik chiqa boshlaydi.\n\n` +
      `✅ «${title}» добавлен в сеть каналов Yollla. Как только администратор выберет сферу ` +
      `и регион, вакансии начнут публиковаться в канале автоматически.`,
  });
}

// deno-lint-ignore no-explicit-any
async function onMessage(msg: any): Promise<void> {
  const text: string = typeof msg?.text === "string" ? msg.text.trim() : "";
  const chatId = msg?.chat?.id;
  if (!chatId || !text.startsWith("/start")) return;

  const token = text.split(/\s+/)[1]?.trim() ?? "";
  if (!token || token.length > 64) return;

  // Atomically consume the unexpired one-time token and bind (or re-bind)
  // `telegram_chat_id` without failing on stale links from a prior profile.
  const { data: linked, error } = await client().rpc("complete_telegram_link", {
    p_token: token,
    p_chat_id: String(chatId),
    p_username: typeof msg?.chat?.username === "string" ? msg.chat.username : null,
  });
  if (error || linked !== true) return;

  const botToken = await telegramBotToken();
  if (!botToken) return;
  await tgCall(botToken, "sendMessage", {
    chat_id: chatId,
    text: "✅ Yollla ulandi! Endi vakansiya va arizalar boʻyicha bildirishnomalar shu yerga keladi.",
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  const denied = await requireTelegramSecret(req);
  if (denied) return denied;

  const update = await req.json().catch(() => ({}));
  // Always answer 200: a failed update is not retried usefully, and a non-2xx
  // makes Telegram hold back every update after it.
  try {
    if (update?.my_chat_member) await onChannelMember(update.my_chat_member);
    else if (update?.message) await onMessage(update.message);
  } catch (e) {
    console.error("telegram-webhook", e);
  }
  return json({ ok: true });
});
