"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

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
  const categoryId = field(formData, "categoryId");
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
    },
    backTo,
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
