import "server-only";

import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";
import { botUrl } from "@/lib/telegram-link";

export interface TelegramLinkState {
  /** The bot's username, null while no bot token is saved on the server. */
  bot: string | null;
  linked: boolean;
  /** The linked chat's @username, when Telegram reported one. */
  username: string | null;
}

const NONE: TelegramLinkState = { bot: null, linked: false, username: null };

/**
 * Whether the signed-in person's Telegram is linked, and the bot to link it
 * with. The link row is readable by its owner only (RLS, 0020); the bot's
 * username is public (0116).
 */
export async function getTelegramLinkState(): Promise<TelegramLinkState> {
  if (!hasSupabase()) return NONE;
  try {
    const supabase = await createClient();
    const [botRes, userRes] = await Promise.all([
      supabase.rpc("telegram_bot_username"),
      supabase.auth.getUser(),
    ]);
    const raw = typeof botRes.data === "string" ? botRes.data : null;
    const bot = botUrl(raw) ? raw : null;
    const user = userRes.data.user;
    if (!user) return { ...NONE, bot };
    const { data: row } = await supabase
      .from("telegram_links")
      .select("username")
      .eq("profile_id", user.id)
      .maybeSingle();
    return {
      bot,
      linked: row != null,
      username: (row?.username as string | null | undefined) ?? null,
    };
  } catch (e) {
    console.error("getTelegramLinkState failed", e);
    return NONE;
  }
}
