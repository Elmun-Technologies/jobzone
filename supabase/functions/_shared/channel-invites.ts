// channel-invites.ts — a link into every channel that has no @username (0167).
//
// Free of Deno and of the database client, so the Node tests drive it with a
// fake Telegram and a fake store.

import type { TgReply } from "./telegram-bot.ts";

export interface ChannelRow {
  chat_id: string;
  username: string | null;
  invite_url: string | null;
}

/** The private channels nobody can join yet: each chat once. */
export function chatsWithoutLink(rows: ChannelRow[]): string[] {
  const linked = new Set(rows.filter((r) => r.username || r.invite_url).map((r) => r.chat_id));
  return [...new Set(rows.map((r) => r.chat_id))]
    // A chat mapped by its @username is public already.
    .filter((chat) => /^-?\d+$/.test(chat) && !linked.has(chat));
}

/**
 * Makes the missing links. A channel where the bot may not invite is skipped
 * and tried again by the next run; a rate limit ends this one.
 */
export async function createMissingInvites(
  rows: ChannelRow[],
  call: (method: string, body: Record<string, unknown>) => Promise<TgReply<{ invite_link?: string }>>,
  save: (chatId: string, url: string) => Promise<void>,
): Promise<{ created: number; errors: Record<string, string> }> {
  const errors: Record<string, string> = {};
  let created = 0;
  for (const chat of chatsWithoutLink(rows)) {
    const res = await call("createChatInviteLink", { chat_id: chat, name: "yollla.uz" });
    const url = res.result?.invite_link;
    if (res.ok && url) {
      await save(chat, url);
      created++;
      continue;
    }
    errors[chat] = String(res.description ?? "no link").slice(0, 200);
    if (res.error_code === 429) break;
  }
  return { created, errors };
}
