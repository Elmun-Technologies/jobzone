import "server-only";

import { unstable_cache } from "next/cache";

import { createPublicClient } from "@/lib/supabase/server";

import { hasSupabase } from "./supabase-env";

/**
 * The Telegram channels a vacancy is auto-posted to (0058), read for the
 * public employer page.
 *
 * This is the platform's distribution and, until now, it was invisible: the
 * mapping existed only in the admin CMS, so an employer deciding where to post
 * had no way to know their vacancy also reaches a channel for their trade and
 * their region. Saying it — with the real list, not a claim — is the strongest
 * argument the employer side has.
 */

const REVALIDATE = 3600;

const INVITE_URL = /^https:\/\/t\.me\/(\+|joinchat\/)[A-Za-z0-9_-]{8,64}$/;

/**
 * Which slice of the feed a channel carries (0101): every vacancy, one trade,
 * one region, or one trade in one region (the 0058 pair); or the work paid by
 * the day or the shift, of every trade (0164).
 */
export type TelegramChannelKind =
  "main" | "trade" | "region" | "pair" | "daily";

export interface PublicTelegramChannel {
  id: string;
  kind: TelegramChannelKind;
  /** Channel name as the team entered it, or the handle as a fallback. */
  title: string;
  /** Public @handle, when the channel was mapped by username rather than id. */
  handle: string | null;
  /**
   * t.me link: the public handle, else the invite link the bot made (0167);
   * null for a private channel that has none yet.
   */
  url: string | null;
  /** Empty for the main, region and daily channels, which carry every trade. */
  categoryName: string;
  /** Canonical viloyat, or null for the main and trade-wide channels. */
  region: string | null;
}

const _getPublicTelegramChannels = unstable_cache(
  async (): Promise<PublicTelegramChannel[]> => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("telegram_channels")
      // Every column: the site is deployed before the database gets `daily`.
      .select("*, job_categories(name)")
      .eq("is_active", true);
    if (error) throw error;
    return (data ?? [])
      .map((row) => {
        const r = row as Record<string, unknown>;
        const chatId = String(r.chat_id ?? "");
        // The CMS accepts either a numeric chat id or a public @username; only
        // a username can be linked, and only it is safe to show. A channel
        // that registered itself (0108) carries the username Telegram gave.
        const username = r.username ? String(r.username) : "";
        const handle = chatId.startsWith("@")
          ? chatId
          : /^[A-Za-z0-9_]{4,64}$/.test(username)
            ? `@${username}`
            : null;
        const invite = String(r.invite_url ?? "");
        const category = r.job_categories as { name?: string } | null;
        const hasCategory = Boolean(r.category_id);
        const region = r.region ? String(r.region) : null;
        const kind: TelegramChannelKind = r.daily
          ? "daily"
          : hasCategory
            ? region
              ? "pair"
              : "trade"
            : region
              ? "region"
              : "main";
        return {
          id: String(r.id),
          kind,
          title: r.title ? String(r.title) : (handle ?? ""),
          handle,
          url: handle
            ? `https://t.me/${handle.slice(1)}`
            : INVITE_URL.test(invite)
              ? invite
              : null,
          categoryName: category?.name ? String(category.name) : "",
          region,
        };
      })
      .filter((c) => c.title !== "")
      .sort((a, b) => a.categoryName.localeCompare(b.categoryName));
  },
  ["public-telegram-channels"],
  { tags: ["telegram-channels"], revalidate: REVALIDATE },
);

/** Active channels for the public employer page (empty when unconfigured). */
export async function getPublicTelegramChannels(): Promise<
  PublicTelegramChannel[]
> {
  if (!hasSupabase()) return [];
  try {
    return await _getPublicTelegramChannels();
  } catch (e) {
    console.error("getPublicTelegramChannels failed", e);
    return [];
  }
}
