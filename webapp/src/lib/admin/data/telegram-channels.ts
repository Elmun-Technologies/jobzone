import "server-only";

import { createClient } from "@/lib/supabase/server";

import type { AdminChannelDelivery, AdminTelegramChannelRow } from "../types";
import { adminReadClient } from "./shared";

/**
 * Every category+region -> Telegram channel mapping (0058), pending ones
 * (0108: registered by the bot, not placed yet) included — the set is
 * small and bounded (one channel per category/region pair, capped by 12
 * categories x 14 regions), so like categories this returns everything in
 * one round trip, no pagination.
 */
export async function getAdminTelegramChannels(): Promise<
  AdminTelegramChannelRow[] | null
> {
  const client = await adminReadClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from("telegram_channels")
      .select(
        "id, category_id, region, chat_id, title, is_active, created_at, pending, username, bot_status, bot_status_at, lang, job_categories(name)",
      )
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      const category = r.job_categories as { name?: string } | null;
      return {
        id: String(r.id),
        categoryId: r.category_id ? String(r.category_id) : null,
        categoryName: category?.name ? String(category.name) : "",
        region: r.region ? String(r.region) : null,
        chatId: String(r.chat_id),
        title: r.title ? String(r.title) : null,
        isActive: Boolean(r.is_active ?? true),
        createdAt: String(r.created_at ?? ""),
        pending: Boolean(r.pending ?? false),
        username: r.username ? String(r.username) : null,
        botStatus: r.bot_status ? String(r.bot_status) : null,
        botStatusAt: r.bot_status_at ? String(r.bot_status_at) : null,
        lang: r.lang === "ru" ? "ru" : "uz",
      };
    });
  } catch (e) {
    console.error("getAdminTelegramChannels failed", e);
    return [];
  }
}

/** Delivery numbers of the live channels, by chat id; empty when unreadable. */
export async function getChannelDelivery(): Promise<
  Map<string, AdminChannelDelivery>
> {
  const out = new Map<string, AdminChannelDelivery>();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_channel_delivery");
  if (error) {
    console.error("admin_channel_delivery failed", error.message);
    return out;
  }
  for (const r of (data ?? []) as Record<string, unknown>[]) {
    out.set(String(r.chat_id), {
      sent: Number(r.sent ?? 0),
      sentToday: Number(r.sent_today ?? 0),
      queued: Number(r.queued ?? 0),
      failed: Number(r.failed ?? 0),
      lastSentAt: r.last_sent_at ? String(r.last_sent_at) : null,
      error: r.error ? String(r.error) : null,
    });
  }
  return out;
}
