"use server";

import { revalidatePath } from "next/cache";

import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";
import { botStartUrl } from "@/lib/telegram-link";

export type StartTelegramLinkResult =
  | { url: string }
  | { error: "signed_out" | "no_bot" | "unknown" };

/**
 * Mints a one-time token (valid 15 minutes, one per person) and returns the
 * t.me link that hands it to the bot. The bot's /start handler makes the
 * link (complete_telegram_link, service role), so this grants nothing by
 * itself.
 */
export async function startTelegramLink(): Promise<StartTelegramLinkResult> {
  if (!hasSupabase()) return { error: "unknown" };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "signed_out" };

  const { data: bot } = await supabase.rpc("telegram_bot_username");
  if (typeof bot !== "string" || !bot) return { error: "no_bot" };

  const { data: token, error } = await supabase.rpc("start_telegram_link");
  if (error) {
    console.error("start_telegram_link failed", error);
    return { error: "unknown" };
  }
  const url = botStartUrl(bot, typeof token === "string" ? token : null);
  return url ? { url } : { error: "unknown" };
}

/** Removes the person's own link (RLS: `telegram_links delete own`). */
export async function unlinkTelegram(
  locale: string,
): Promise<{ ok: boolean }> {
  if (!hasSupabase()) return { ok: false };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false };
  const { error } = await supabase
    .from("telegram_links")
    .delete()
    .eq("profile_id", user.id);
  if (error) {
    console.error("unlink telegram failed", error);
    return { ok: false };
  }
  revalidatePath(`/${locale}/account/settings`);
  revalidatePath(`/${locale}/employer`);
  return { ok: true };
}
