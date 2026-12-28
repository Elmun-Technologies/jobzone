// telegram-bot.ts — the bot's own wiring: the webhook secret, and pointing
// Telegram at telegram-webhook without anyone running setWebhook by hand.
//
// The secret: TELEGRAM_WEBHOOK_SECRET when set; otherwise one derived from the
// bot token (sha256), so setting TELEGRAM_BOT_TOKEN alone is enough. Whoever
// holds the token controls the bot anyway; the derived value does not reveal
// the token, and without the token it cannot be computed.
//
// ensureTelegramWebhook() is called by the hourly cron and by the admin
// panel's Telegram page: it sets the webhook when it is missing, points
// elsewhere, lacks an update type we need, or Telegram reports that our
// endpoint refuses it (a changed secret).

import { createHash } from "node:crypto";
import { integrationKey, serviceRpc } from "./integrations.ts";

/** Update types telegram-webhook handles (callback_query: the employer bot). */
export const WEBHOOK_UPDATES = ["message", "callback_query", "my_chat_member"] as const;

/** The bot token in use: the admin panel's, else TELEGRAM_BOT_TOKEN. */
export function telegramBotToken(): Promise<string | null> {
  return integrationKey("telegram_bot_token");
}

/**
 * The webhook secret for [botToken] (default: the environment's token, which
 * is all a caller without the panel's value can know).
 */
export function telegramWebhookSecret(
  botToken: string | null = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? null,
): string | null {
  const explicit = (Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? "").trim();
  if (explicit) return explicit;
  const token = (botToken ?? "").trim();
  if (!token) return null;
  // Telegram allows 1-256 characters of A-Z a-z 0-9 _ -; hex fits.
  return createHash("sha256").update(`yolla-telegram-webhook:${token}`).digest("hex");
}

/** The public URL Telegram must call, or null when it cannot be known. */
export function telegramWebhookUrl(): string | null {
  const base = (Deno.env.get("SUPABASE_PUBLIC_URL") ?? "").trim().replace(/\/+$/, "");
  if (!/^https:\/\//i.test(base)) return null;
  return `${base}/functions/v1/telegram-webhook`;
}

export interface WebhookInfo {
  url: string;
  pending_update_count?: number;
  last_error_date?: number;
  last_error_message?: string;
  allowed_updates?: string[];
}

/** Whether the webhook Telegram has on file needs to be (re)set. */
export function webhookNeedsSetting(
  info: WebhookInfo | null,
  target: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!info) return true;
  if (info.url !== target) return true;
  // No list on file is Telegram's default: every common type, ours included.
  const allowed = info.allowed_updates;
  if (allowed && !WEBHOOK_UPDATES.every((u) => allowed.includes(u))) return true;
  // Our endpoint refused Telegram within the last two hours: the secret it
  // expects has changed. Setting the webhook again clears the error.
  const recent = (info.last_error_date ?? 0) > nowSec - 2 * 3600;
  return recent && /\b(401|403|503)\b/.test(info.last_error_message ?? "");
}

export interface TgReply<T = unknown> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
  /** Set on a 429: how long to stay quiet. */
  parameters?: { retry_after?: number };
}

export async function tgCall<T = unknown>(
  token: string,
  method: string,
  body?: Record<string, unknown>,
  fetchFn: typeof fetch = fetch,
): Promise<TgReply<T>> {
  try {
    const res = await fetchFn(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(10_000),
    });
    return await res.json();
  } catch (e) {
    return { ok: false, description: e instanceof Error ? e.message : String(e) };
  }
}

export interface WebhookState {
  configured: boolean;
  target: string | null;
  changed: boolean;
  info: WebhookInfo | null;
  error?: string;
}

/**
 * Make sure Telegram delivers the bot's updates to telegram-webhook. With
 * `force` it sets the webhook even when it looks right.
 */
export async function ensureTelegramWebhook(force = false): Promise<WebhookState> {
  const token = (await telegramBotToken()) ?? "";
  const target = telegramWebhookUrl();
  const secret = telegramWebhookSecret(token);
  await rememberBotUsername(token);
  if (!token || !target || !secret) {
    return { configured: false, target, changed: false, info: null };
  }
  const before = await tgCall<WebhookInfo>(token, "getWebhookInfo");
  const info = before.ok ? before.result ?? null : null;
  if (!force && !webhookNeedsSetting(info, target)) {
    await setBotCommands(token);
    return { configured: true, target, changed: false, info };
  }
  const set = await tgCall(token, "setWebhook", {
    url: target,
    secret_token: secret,
    allowed_updates: [...WEBHOOK_UPDATES],
    max_connections: 10,
  });
  if (!set.ok) {
    return {
      configured: true,
      target,
      changed: false,
      info,
      error: set.description ?? "setWebhook failed",
    };
  }
  await setBotCommands(token);
  const after = await tgCall<WebhookInfo>(token, "getWebhookInfo");
  return { configured: true, target, changed: true, info: after.ok ? after.result ?? null : info };
}

/**
 * Stores the bot's username for the clients' t.me links (0116): the web
 * links a person's Telegram with t.me/<bot>?start=<token>. With no token the
 * stored name is removed. A failed getMe changes nothing.
 */
export async function rememberBotUsername(
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  if (!token) {
    await serviceRpc("set_telegram_bot_username", { p_username: null }, fetchFn);
    return;
  }
  const me = await tgCall<{ username?: string }>(token, "getMe", undefined, fetchFn);
  const name = me.ok ? me.result?.username : undefined;
  if (name) await serviceRpc("set_telegram_bot_username", { p_username: name }, fetchFn);
}

/** The bot's menu (the employer bot's commands), in Uzbek and Russian. */
export const BOT_COMMANDS = {
  uz: [
    { command: "start", description: "Vakansiya joylash" },
    { command: "ulash", description: "Yolla akkauntini ulash" },
    { command: "suhbat", description: "Saralash suhbatini davom ettirish" },
    { command: "help", description: "Yordam" },
  ],
  ru: [
    { command: "start", description: "Разместить вакансию" },
    { command: "ulash", description: "Привязать аккаунт Yolla" },
    { command: "suhbat", description: "Продолжить отборочное собеседование" },
    { command: "help", description: "Помощь" },
  ],
} as const;

/** Writes the menu on every check (two cheap calls); a failure changes nothing else. */
async function setBotCommands(token: string): Promise<void> {
  await tgCall(token, "setMyCommands", { commands: BOT_COMMANDS.uz });
  await tgCall(token, "setMyCommands", { commands: BOT_COMMANDS.ru, language_code: "ru" });
}
