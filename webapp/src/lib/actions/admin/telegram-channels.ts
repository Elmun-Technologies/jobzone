"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { DAILY_CHANNEL } from "@/lib/admin/channel-suggest";
import { getTelegramBotStatus } from "@/lib/admin/data/telegram-bot";
import { hasSupabase } from "@/lib/data/supabase-env";
import { normalizeAppLocale } from "@/lib/safe-origin";
import { createClient } from "@/lib/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function backPath(formData: FormData): string {
  const locale = normalizeAppLocale(field(formData, "locale"));
  return `/${locale}/admin/telegram-channels`;
}

async function runAdminRpc(
  fn: string,
  args: Record<string, unknown>,
  backTo: string,
): Promise<void> {
  if (!hasSupabase()) {
    revalidatePath(backTo);
    return;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    console.error(`${fn} failed`, error);
    redirect(`${backTo}?notice=err`);
  }
  revalidatePath(backTo);
}

export async function upsertTelegramChannel(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const id = field(formData, "id");
  const picked = field(formData, "categoryId");
  const daily = picked === DAILY_CHANNEL;
  const categoryId = daily ? "" : picked;
  const chatId = field(formData, "chatId");
  // An empty category is "every trade": the main or a region channel (0101).
  if (
    (categoryId && !UUID_RE.test(categoryId)) ||
    !chatId ||
    chatId.length > 120
  ) {
    redirect(`${backTo}?notice=err`);
  }
  if (id && !UUID_RE.test(id)) redirect(`${backTo}?notice=err`);

  await runAdminRpc(
    "admin_upsert_telegram_channel",
    {
      p_id: id || null,
      p_category_id: categoryId || null,
      p_region: field(formData, "region").slice(0, 100) || null,
      p_chat_id: chatId,
      p_title: field(formData, "title").slice(0, 160) || null,
      p_is_active: field(formData, "isActive") !== "0",
      p_lang: field(formData, "lang") === "ru" ? "ru" : "uz",
      // Named only when it is one: the database may not know it yet.
      ...(daily ? { p_daily: true } : {}),
    },
    backTo,
  );
}

/** Drop a channel that registered itself but should not join (0108). */
export async function dismissTelegramChannel(
  formData: FormData,
): Promise<void> {
  const backTo = backPath(formData);
  const id = field(formData, "id");
  if (!UUID_RE.test(id)) redirect(`${backTo}?notice=err`);
  await runAdminRpc("admin_dismiss_telegram_channel", { p_id: id }, backTo);
}

/** Point Telegram at the webhook again, even when it looks connected. */
export async function reconnectTelegramBot(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const status = await getTelegramBotStatus(true);
  revalidatePath(backTo);
  redirect(
    `${backTo}?notice=${status?.webhookConnected ? "bot-ok" : "bot-err"}`,
  );
}

export async function setTelegramChannelActive(
  formData: FormData,
): Promise<void> {
  const backTo = backPath(formData);
  const id = field(formData, "id");
  if (!UUID_RE.test(id)) redirect(`${backTo}?notice=err`);

  await runAdminRpc(
    "admin_set_telegram_channel_active",
    { p_id: id, p_active: field(formData, "active") === "1" },
    backTo,
  );
}
