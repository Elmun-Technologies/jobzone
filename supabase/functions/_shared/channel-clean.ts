// channel-clean.ts — takes the posts of closed vacancies down (0169).
//
// Free of Deno and of the database client, so the Node tests drive it with a
// fake Telegram and a fake store.

import type { TgReply } from "./telegram-bot.ts";

export interface PostsToRemove {
  chat_id: string;
  /** At most 100, Telegram's limit for one deleteMessages. */
  message_ids: number[];
}

/**
 * One call per chat. Telegram skips a message that is already gone, so an ok
 * settles them all; a refused chat keeps its posts and is tried again by the
 * next run. A rate limit ends this one.
 */
export async function removeClosedPosts(
  chats: PostsToRemove[],
  call: (method: string, body: Record<string, unknown>) => Promise<TgReply>,
  removed: (chatId: string, messageIds: number[]) => Promise<void>,
): Promise<{ removed: number; errors: Record<string, string> }> {
  const errors: Record<string, string> = {};
  let count = 0;
  for (const c of chats) {
    if (c.message_ids.length === 0) continue;
    const res = await call("deleteMessages", { chat_id: c.chat_id, message_ids: c.message_ids });
    if (res.ok) {
      await removed(c.chat_id, c.message_ids);
      count += c.message_ids.length;
      continue;
    }
    errors[c.chat_id] = String(res.description ?? `HTTP ${res.error_code ?? "?"}`).slice(0, 200);
    if (res.error_code === 429) break;
  }
  return { removed: count, errors };
}
