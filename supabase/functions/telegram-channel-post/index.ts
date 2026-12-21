// telegram-channel-post — the platform's self-marketing loop.
//
// Two callers:
//   { job_id }         the `trg_telegram_channel_dispatch` trigger (0058 /
//                      0096), when a job becomes 'open': the vacancy is posted
//                      to its trade and region channels (channel-routing.ts),
//                      each in the channel's language (0108).
//   { mode: "digest" } the hourly cron (0108): the main channel gets one post
//                      listing the vacancies opened since its last digest.
//                      The same run makes sure Telegram still delivers the
//                      bot's updates to telegram-webhook.
//
// The job_id call also pings IndexNow (Yandex, Bing…) with the job's page in
// every locale, so a new vacancy is crawled in minutes, not days. That runs
// before the Telegram part and does not need the bot token.
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, EDGE_SHARED_SECRET
// Optional: TELEGRAM_BOT_TOKEN (channel posts), INDEXNOW_KEY (the same value
//           as the web app's INDEXNOW_KEY), WEBAPP_URL (default
//           https://www.yollla.uz, the canonical host), SUPABASE_PUBLIC_URL
//           (where Telegram reaches telegram-webhook)

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireEdgeSecret } from "../_shared/auth.ts";
import { channelsForJob, isMainChannel } from "../_shared/channel-routing.ts";
import {
  type ChannelPost,
  DIGEST_MAX_ITEMS,
  digestPost,
  jobPost,
  normalizeChannelLang,
  type PostJob,
  TELEGRAM_CAPTION_LIMIT,
} from "../_shared/channel-post-text.ts";
import { indexNowPayload, submitIndexNow } from "../_shared/indexnow.ts";
import { ensureTelegramWebhook, telegramBotToken, tgCall } from "../_shared/telegram-bot.ts";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ChannelRecord {
  id: string;
  chat_id: string;
  category_id: string | null;
  region: string | null;
  lang: string | null;
  last_digest_at?: string | null;
}

async function send(
  botToken: string,
  chatId: string,
  post: ChannelPost,
  photo: string | null,
): Promise<boolean> {
  const reply_markup = { inline_keyboard: [[{ text: post.button.text, url: post.button.url }]] };
  if (photo && post.text.length <= TELEGRAM_CAPTION_LIMIT) {
    const res = await tgCall(botToken, "sendPhoto", {
      chat_id: chatId,
      photo,
      caption: post.text,
      parse_mode: "HTML",
      reply_markup,
    });
    if (res.ok) return true;
  }
  const res = await tgCall(botToken, "sendMessage", {
    chat_id: chatId,
    text: post.text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup,
  });
  return res.ok;
}

async function postJob(supa: SupabaseClient, jobId: string, webappUrl: string) {
  const { data: job } = await supa
    .from("jobs")
    .select(
      "id, title, region, district, city, salary_min, salary_max, salary_period, currency, company_id, category_id, status, blocked_at",
    )
    .eq("id", jobId)
    .maybeSingle();
  if (!job || job.status !== "open" || job.blocked_at) {
    return { ok: true, skipped: "job not open" };
  }

  const { data: company } = await supa
    .from("companies")
    .select("name, blocked_at")
    .eq("id", job.company_id)
    .maybeSingle();
  if (company?.blocked_at) {
    return { ok: true, skipped: "company blocked" };
  }

  const ping = indexNowPayload(webappUrl, Deno.env.get("INDEXNOW_KEY"), [`/jobs/${job.id}`]);
  const indexnow = ping ? await submitIndexNow(ping) : "skipped";

  const botToken = await telegramBotToken();
  if (!botToken) return { ok: true, skipped: "no bot token", indexnow };

  const [{ data: category }, { data: channels }] = await Promise.all([
    job.category_id
      ? supa
          .from("job_categories")
          .select("banner_url")
          .eq("id", job.category_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // Every live row: the network is a few dozen channels, and the main and
    // region channels carry no category (0101).
    supa
      .from("telegram_channels")
      .select("id, chat_id, category_id, region, lang")
      .eq("is_active", true)
      .eq("pending", false),
  ]);

  // The main channel takes this vacancy in its hourly digest.
  const target = channelsForJob((channels ?? []) as ChannelRecord[], job).filter(
    (c) => !isMainChannel(c),
  );
  if (target.length === 0) {
    return { ok: true, skipped: "no channel mapped", indexnow };
  }

  const item: PostJob = { ...job, company_name: company?.name ?? null };
  const photo = (category?.banner_url as string | null | undefined) ?? null;
  let sent = 0;
  for (const channel of target) {
    const post = jobPost(item, normalizeChannelLang(channel.lang), webappUrl);
    if (await send(botToken, channel.chat_id, post, photo)) sent++;
  }
  return { ok: true, sent, matched: target.length, indexnow };
}

async function postDigest(supa: SupabaseClient, webappUrl: string) {
  const botToken = await telegramBotToken();
  if (!botToken) return { ok: true, skipped: "no bot token" };

  // Self-healing wiring: the first hourly run after the token is set connects
  // the bot, and a changed URL or secret is put right within the hour.
  const webhook = await ensureTelegramWebhook().catch(() => null);

  const { data: mains } = await supa
    .from("telegram_channels")
    .select("id, chat_id, category_id, region, lang, last_digest_at")
    .eq("is_active", true)
    .eq("pending", false)
    .is("category_id", null)
    .is("region", null);

  const results: Record<string, unknown>[] = [];
  for (const ch of (mains ?? []) as ChannelRecord[]) {
    const prev = ch.last_digest_at ?? null;
    const until = new Date().toISOString();
    const since = prev ?? new Date(Date.now() - 3600_000).toISOString();

    // Claim the window first, so two overlapping runs never post it twice.
    let claim = supa.from("telegram_channels").update({ last_digest_at: until }).eq("id", ch.id);
    claim = prev ? claim.eq("last_digest_at", prev) : claim.is("last_digest_at", null);
    const { data: claimed } = await claim.select("id");
    if (!claimed || claimed.length === 0) {
      results.push({ chat: ch.chat_id, skipped: "claimed by another run" });
      continue;
    }

    const { data: rows, count } = await supa
      .from("jobs")
      .select("id, title, region, salary_min, salary_max, salary_period, currency, company_id", {
        count: "exact",
      })
      .eq("status", "open")
      .is("blocked_at", null)
      .gt("first_published_at", since)
      .lte("first_published_at", until)
      .order("first_published_at", { ascending: false })
      .limit(DIGEST_MAX_ITEMS * 2);
    let jobs = (rows ?? []) as (PostJob & { company_id: string })[];
    let total = count ?? jobs.length;

    // Leave out vacancies of blocked companies.
    const companyIds = [...new Set(jobs.map((j) => j.company_id))];
    if (companyIds.length > 0) {
      const { data: blocked } = await supa
        .from("companies")
        .select("id")
        .in("id", companyIds)
        .not("blocked_at", "is", null);
      const out = new Set((blocked ?? []).map((b) => String(b.id)));
      if (out.size > 0) {
        const before = jobs.length;
        jobs = jobs.filter((j) => !out.has(j.company_id));
        total -= before - jobs.length;
      }
    }

    const post = digestPost(jobs, normalizeChannelLang(ch.lang), webappUrl, total);
    if (!post) {
      results.push({ chat: ch.chat_id, posted: 0 });
      continue;
    }
    if (await send(botToken, ch.chat_id, post, null)) {
      results.push({ chat: ch.chat_id, posted: total });
    } else {
      // Give the window back, so the next run tries these vacancies again.
      await supa
        .from("telegram_channels")
        .update({ last_digest_at: prev })
        .eq("id", ch.id)
        .eq("last_digest_at", until);
      results.push({ chat: ch.chat_id, error: "send failed" });
    }
  }

  return {
    ok: true,
    digests: results,
    webhook: webhook
      ? { configured: webhook.configured, changed: webhook.changed, error: webhook.error ?? null }
      : null,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const denied = requireEdgeSecret(req);
  if (denied) return denied;

  const payload = await req.json().catch(() => ({}));
  const supa = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const webappUrl = (Deno.env.get("WEBAPP_URL") ?? "https://www.yollla.uz").replace(/\/+$/, "");

  if (payload?.mode === "digest") {
    return json(await postDigest(supa, webappUrl));
  }

  const jobId = String(payload?.job_id ?? payload?.record?.id ?? "").trim();
  if (!UUID_RE.test(jobId)) return json({ ok: false, error: "missing job_id" }, 400);
  return json(await postJob(supa, jobId, webappUrl));
});
