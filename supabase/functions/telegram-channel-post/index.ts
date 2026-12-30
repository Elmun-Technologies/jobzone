// telegram-channel-post — the platform's self-marketing loop.
//
// Four callers:
//   { mode: "post" }    the cron, every minute while something is owed (0161):
//                       posts open vacancies to every channel they belong to,
//                       each in the channel's language. What is owed is worked
//                       out in SQL (claim_channel_posts), so a vacancy that a
//                       rate limit or a restart held up is simply still owed,
//                       and a new channel gets the vacancies already open.
//   { mode: "clean" }   the cron, every ten minutes while there is something to
//                       take down (0169): deletes the posts of vacancies that
//                       closed, expired or were blocked.
//   { mode: "webhook" } the hourly cron: makes sure Telegram still delivers
//                       the bot's updates to telegram-webhook, and that every
//                       private channel has an invite link to show (0167).
//   { job_id }          the `trg_telegram_channel_dispatch` trigger (0058 /
//                       0096), when a job becomes 'open': pings IndexNow
//                       (Yandex, Bing…) with the job's page in every locale,
//                       and Google's Indexing API (JobPosting pages) with
//                       the uz and ru copies, so a new vacancy is crawled in
//                       minutes, not days.
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, EDGE_SHARED_SECRET
// Optional: TELEGRAM_BOT_TOKEN (channel posts), INDEXNOW_KEY (the same value
//           as the web app's INDEXNOW_KEY), GOOGLE_INDEXING_SERVICE_ACCOUNT
//           and GOOGLE_INDEXING_LOCALES (see _shared/google-indexing.ts), WEBAPP_URL (default
//           https://www.yollla.uz, the canonical host), SUPABASE_PUBLIC_URL
//           (where Telegram reaches telegram-webhook)

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireEdgeSecret } from "../_shared/auth.ts";
import { type PostsToRemove, removeClosedPosts } from "../_shared/channel-clean.ts";
import {
  type ClaimedChannelPost,
  deliverChannelPosts,
  type DeliveryStore,
} from "../_shared/channel-delivery.ts";
import { type ChannelRow, createMissingInvites } from "../_shared/channel-invites.ts";
import { channelSiteUrl } from "../_shared/channel-post-text.ts";
import {
  indexingLocales,
  indexingUrls,
  notifyGoogle,
  parseServiceAccount,
} from "../_shared/google-indexing.ts";
import { indexNowPayload, submitIndexNow } from "../_shared/indexnow.ts";
import { ensureTelegramWebhook, telegramBotToken, tgCall } from "../_shared/telegram-bot.ts";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function pingIndexNow(supa: SupabaseClient, jobId: string, webappUrl: string) {
  const { data: job } = await supa
    .from("jobs")
    .select("id, status, blocked_at, companies(blocked_at)")
    .eq("id", jobId)
    .maybeSingle();
  if (!job || job.status !== "open" || job.blocked_at) {
    return { ok: true, skipped: "job not open" };
  }
  const company = job.companies as { blocked_at?: string | null } | null;
  if (company?.blocked_at) return { ok: true, skipped: "company blocked" };
  const path = `/jobs/${job.id}`;
  const ping = indexNowPayload(webappUrl, Deno.env.get("INDEXNOW_KEY"), [path]);
  const [indexnow, google] = await Promise.all([
    ping ? submitIndexNow(ping) : Promise.resolve("skipped" as const),
    // Google takes no IndexNow; its Indexing API accepts JobPosting pages.
    notifyGoogle(
      indexingUrls(webappUrl, path, indexingLocales(Deno.env.get("GOOGLE_INDEXING_LOCALES"))),
      "URL_UPDATED",
      parseServiceAccount(Deno.env.get("GOOGLE_INDEXING_SERVICE_ACCOUNT")),
    ),
  ]);
  return { ok: true, indexnow, google };
}

function deliveryStore(supa: SupabaseClient): DeliveryStore {
  const post = async (chatId: string, jobId: string, patch: Record<string, unknown>) => {
    const { error } = await supa.from("telegram_channel_posts")
      .update(patch).eq("chat_id", chatId).eq("job_id", jobId);
    if (error) throw new Error(error.message);
  };
  const chat = async (chatId: string, patch: Record<string, unknown>) => {
    const { error } = await supa.from("telegram_chat_state").update(patch).eq("chat_id", chatId);
    if (error) throw new Error(error.message);
  };
  return {
    sent: (c, j, messageId, photoId) =>
      post(c, j, {
        sent_at: new Date().toISOString(),
        message_id: messageId,
        photo_id: photoId,
        error: null,
      }),
    // claimed_at stays: the next try is five minutes away.
    failed: (c, j, error) => post(c, j, { error }),
    release: (c, j, attempts) => post(c, j, { claimed_at: null, attempts }),
    pause: (c, seconds, error) =>
      chat(c, {
        post_after: new Date(Date.now() + seconds * 1000).toISOString(),
        ...(error ? { error, error_at: new Date().toISOString() } : {}),
      }),
    healthy: (c) => chat(c, { error: null, error_at: null }),
  };
}

async function postToChannels(supa: SupabaseClient, webappUrl: string, startedAt: number) {
  const token = await telegramBotToken();
  if (!token) return { ok: true, skipped: "no bot token" };
  const { data, error } = await supa.rpc("claim_channel_posts", {});
  if (error) return { ok: false, error: error.message };
  const channels = await deliverChannelPosts(
    (data ?? []) as ClaimedChannelPost[],
    (method, body) => tgCall(token, method, body),
    deliveryStore(supa),
    { webappUrl, startedAt },
  );
  for (const [chat, r] of Object.entries(channels)) {
    if (r.error) console.error("telegram-channel-post", chat, r.error);
  }
  return { ok: true, channels };
}

async function cleanChannels(supa: SupabaseClient) {
  const token = await telegramBotToken();
  if (!token) return { ok: true, skipped: "no bot token" };
  const { data, error } = await supa.rpc("channel_posts_to_remove");
  if (error) return { ok: false, error: error.message };
  const res = await removeClosedPosts(
    (data ?? []) as PostsToRemove[],
    (method, body) => tgCall(token, method, body),
    async (chatId, messageIds) => {
      const { error: e } = await supa.from("telegram_channel_posts")
        .update({ removed_at: new Date().toISOString() })
        .eq("chat_id", chatId).in("message_id", messageIds);
      if (e) throw new Error(e.message);
    },
  );
  for (const [chat, e] of Object.entries(res.errors)) {
    console.error("telegram-channel-post: posts not removed", chat, e);
  }
  return { ok: true, ...res };
}

async function linkPrivateChannels(supa: SupabaseClient) {
  const token = await telegramBotToken();
  if (!token) return { created: 0, errors: {} };
  const { data, error } = await supa.from("telegram_channels")
    .select("chat_id, username, invite_url").eq("is_active", true);
  if (error) throw new Error(error.message);
  return await createMissingInvites(
    (data ?? []) as ChannelRow[],
    (method, body) => tgCall(token, method, body),
    async (chatId, url) => {
      const { error: e } = await supa.from("telegram_channels")
        .update({ invite_url: url }).eq("chat_id", chatId);
      if (e) throw new Error(e.message);
    },
  );
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const denied = requireEdgeSecret(req);
  if (denied) return denied;

  const startedAt = Date.now();
  const payload = await req.json().catch(() => ({}));
  const supa = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const webappUrl = channelSiteUrl(Deno.env.get("WEBAPP_URL"));

  if (payload?.mode === "post") return json(await postToChannels(supa, webappUrl, startedAt));
  if (payload?.mode === "clean") return json(await cleanChannels(supa));
  if (payload?.mode === "webhook") {
    // The first hourly run after the token is set connects the bot, and a
    // changed URL or secret is put right within the hour.
    const w = await ensureTelegramWebhook().catch(() => null);
    const invites = await linkPrivateChannels(supa)
      .catch((e) => ({ created: 0, errors: { all: e instanceof Error ? e.message : String(e) } }));
    for (const [chat, e] of Object.entries(invites.errors)) {
      console.error("telegram-channel-post: no invite link", chat, e);
    }
    return json({
      ok: true,
      invites,
      webhook: w ? { configured: w.configured, changed: w.changed, error: w.error ?? null } : null,
    });
  }

  const jobId = String(payload?.job_id ?? payload?.record?.id ?? "").trim();
  if (!UUID_RE.test(jobId)) return json({ ok: false, error: "missing job_id" }, 400);
  return json(await pingIndexNow(supa, jobId, webappUrl));
});
