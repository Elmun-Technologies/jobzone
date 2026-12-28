// channel-delivery.ts — pays off what is owed to the Telegram channels (0161).
//
// claim_channel_posts() hands a run the next vacancies of every channel; this
// module sends them within Telegram's limits and writes down how each went.
// Free of Deno and of the database client, so the Node tests drive it with a
// fake Telegram, a fake store and a fake clock.

import { type ChannelPost, jobPost, normalizeChannelLang, type PostJob, TELEGRAM_CAPTION_LIMIT } from "./channel-post-text.ts";
import type { TgReply } from "./telegram-bot.ts";

export interface ClaimedChannelPost {
  chat_id: string;
  lang: string | null;
  is_main: boolean;
  /** Opened within the last hour (not backlog). */
  fresh: boolean;
  attempts: number;
  /** What was wrong with the chat before this run. */
  chat_error: string | null;
  /** photo_id: the card as Telegram already has it, from another channel. */
  job: PostJob & { photo_id?: string | null };
}

export interface DeliveryStore {
  sent(chatId: string, jobId: string, messageId: number | null, photoId: string | null): Promise<void>;
  failed(chatId: string, jobId: string, error: string): Promise<void>;
  /** Not tried, or refused for a reason that is not the post's: back in the queue. */
  release(chatId: string, jobId: string, attempts: number): Promise<void>;
  /** Leave the chat alone for [seconds]; [error] is shown to the admin. */
  pause(chatId: string, seconds: number, error: string | null): Promise<void>;
  /** The chat takes posts again. */
  healthy(chatId: string): Promise<void>;
}

/** Telegram allows about 20 messages a minute to one chat. */
export const POST_SPACING_MS = 3_100;
/** The edge runtime stops a worker at 60 s; no new post is started after this. */
export const DELIVERY_UNTIL_MS = 46_000;
const CHANNEL_PAUSE_S = 600;

export type SendProblem =
  | { kind: "wait"; seconds: number }
  | { kind: "channel" }
  | { kind: "post" };

/** What a refused message says about the post, the chat, or our pace. */
export function sendProblem(res: TgReply): SendProblem {
  const code = res.error_code;
  if (code === 429) {
    return { kind: "wait", seconds: Math.min(3600, Math.max(1, res.parameters?.retry_after ?? 30)) };
  }
  // No answer or a fault on Telegram's side, a dead token, a bot that was
  // removed or lost the right to post: every other post would fail the same
  // way, and none of it is the post's fault. (No answer may also mean the post
  // is up; posting it twice is the smaller harm than never.)
  if (code === undefined || code >= 500 || [401, 403, 404].includes(code)) return { kind: "channel" };
  if (
    /chat not found|not enough rights|need administrator|admin.? ?required|write.forbidden|have no rights|channel.private|upgraded to a supergroup/i
      .test(res.description ?? "")
  ) return { kind: "channel" };
  return { kind: "post" };
}

/** Whether a post arrives without a sound: backlog, the main channel, and the night. */
export function isSilent(p: { is_main: boolean; fresh: boolean }, nowMs: number): boolean {
  const hour = (new Date(nowMs).getUTCHours() + 5) % 24; // Tashkent, no DST
  return p.is_main || !p.fresh || hour >= 22 || hour < 8;
}

export interface SentMessage {
  message_id?: number;
  /** The picture in every size, the largest last. */
  photo?: { file_id: string }[];
}
type Call = (method: string, body: Record<string, unknown>) => Promise<TgReply<SentMessage>>;

async function sendPost(
  call: Call,
  chatId: string,
  post: ChannelPost,
  photo: string,
  silent: boolean,
): Promise<TgReply<SentMessage>> {
  const common = {
    chat_id: chatId,
    parse_mode: "HTML",
    disable_notification: silent,
    reply_markup: { inline_keyboard: post.keyboard },
  };
  if (post.text.length <= TELEGRAM_CAPTION_LIMIT) {
    const res = await call("sendPhoto", { ...common, photo, caption: post.text });
    // Only a problem with the picture itself is worth a second message.
    if (res.ok || sendProblem(res).kind !== "post") return res;
  }
  // The same picture as a preview above the text; Telegram drops it if it
  // cannot load it.
  return await call("sendMessage", {
    ...common,
    text: post.text,
    link_preview_options: { url: post.photo, prefer_large_media: true, show_above_text: true },
  });
}

/** Sends one chat's posts in order, spaced; stops at the first refusal of the chat. */
async function deliverChat(
  posts: ClaimedChannelPost[],
  call: Call,
  store: DeliveryStore,
  o: Required<Omit<DeliverOptions, "webappUrl">> & { webappUrl: string },
): Promise<{ sent: number; error?: string }> {
  const chat = posts[0].chat_id;
  let sent = 0;
  let sick = posts[0].chat_error !== null;
  for (let i = 0; i < posts.length; i++) {
    const p = posts[i];
    const releaseRest = async () => {
      for (const r of posts.slice(i)) await store.release(chat, r.job.id, r.attempts - 1);
    };
    if (i > 0) await o.sleep(POST_SPACING_MS);
    if (o.now() - o.startedAt > DELIVERY_UNTIL_MS) {
      await releaseRest();
      return { sent };
    }
    const post = jobPost(p.job, normalizeChannelLang(p.lang), o.webappUrl);
    const res = await sendPost(call, chat, post, p.job.photo_id || post.photo, isSilent(p, o.now()));
    if (res.ok) {
      await store.sent(chat, p.job.id, res.result?.message_id ?? null, res.result?.photo?.at(-1)?.file_id ?? null);
      sent++;
      if (sick) {
        await store.healthy(chat);
        sick = false;
      }
      continue;
    }
    const error = String(res.description ?? `HTTP ${res.error_code ?? "?"}`).slice(0, 300);
    const problem = sendProblem(res);
    if (problem.kind === "post") {
      await store.failed(chat, p.job.id, error);
      continue;
    }
    await releaseRest();
    if (problem.kind === "wait") {
      await store.pause(chat, problem.seconds + 1, null);
    } else {
      await store.pause(chat, CHANNEL_PAUSE_S, error);
    }
    return { sent, error };
  }
  return { sent };
}

export interface DeliverOptions {
  webappUrl: string;
  startedAt?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** Sends everything claimed: chats side by side, each chat's posts one by one. */
export async function deliverChannelPosts(
  claimed: ClaimedChannelPost[],
  call: Call,
  store: DeliveryStore,
  opts: DeliverOptions,
): Promise<Record<string, { sent: number; error?: string }>> {
  const now = opts.now ?? Date.now;
  const o = {
    webappUrl: opts.webappUrl,
    now,
    startedAt: opts.startedAt ?? now(),
    sleep: opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))),
  };
  const chats = new Map<string, ClaimedChannelPost[]>();
  for (const p of claimed) chats.set(p.chat_id, [...(chats.get(p.chat_id) ?? []), p]);
  const out: Record<string, { sent: number; error?: string }> = {};
  await Promise.all([...chats].map(async ([chat, posts]) => {
    try {
      out[chat] = await deliverChat(posts, call, store, o);
    } catch (e) {
      // The store failed: the claims lapse after five minutes.
      out[chat] = { sent: 0, error: e instanceof Error ? e.message.slice(0, 200) : "store failed" };
    }
  }));
  return out;
}
