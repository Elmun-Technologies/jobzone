// telegram-channel-post — the platform's self-marketing loop: when a job
// becomes 'open' the `trg_telegram_channel_dispatch` trigger (0058 / 0096)
// pg_net-POSTs { job_id } here.
//
// The same moment also pings IndexNow (Yandex, Bing…) with the job's page in
// every locale, so a new vacancy is crawled in minutes, not days. That runs
// before the Telegram part and does not need the bot token.
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, EDGE_SHARED_SECRET
// Optional: TELEGRAM_BOT_TOKEN (channel posts), INDEXNOW_KEY (the same value
//           as the web app's INDEXNOW_KEY), WEBAPP_URL (default
//           https://www.yollla.uz, the canonical host)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireEdgeSecret } from "../_shared/auth.ts";
import { channelsForJob } from "../_shared/channel-routing.ts";
import { indexNowPayload, submitIndexNow } from "../_shared/indexnow.ts";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function groupDigits(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function salaryText(
  min: number | null,
  max: number | null,
  currency: string,
): string | null {
  if (min == null && max == null) return null;
  const cur = currency.toUpperCase() === "USD" ? "$" : "soʻm";
  const isUsd = cur === "$";
  const fmt = (n: number) => (isUsd ? `${cur}${groupDigits(n)}` : groupDigits(n));
  let amount: string;
  if (min != null && max != null) amount = `${fmt(min)} - ${fmt(max)}`;
  else if (min != null) amount = `${fmt(min)}+`;
  else amount = fmt(max!);
  return isUsd ? amount : `${amount} ${cur}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const denied = requireEdgeSecret(req);
  if (denied) return denied;

  const payload = await req.json().catch(() => ({}));
  const jobId = String(payload?.job_id ?? payload?.record?.id ?? "").trim();
  if (!UUID_RE.test(jobId)) return json({ ok: false, error: "missing job_id" }, 400);

  const supa = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: job } = await supa
    .from("jobs")
    .select(
      "id, title, region, district, city, salary_min, salary_max, currency, company_id, category_id, status, blocked_at",
    )
    .eq("id", jobId)
    .maybeSingle();
  if (!job || job.status !== "open" || job.blocked_at) {
    return json({ ok: true, skipped: "job not open" });
  }

  const { data: company } = await supa
    .from("companies")
    .select("name, blocked_at")
    .eq("id", job.company_id)
    .maybeSingle();
  if (company?.blocked_at) {
    return json({ ok: true, skipped: "company blocked" });
  }

  const webappUrl = (Deno.env.get("WEBAPP_URL") ?? "https://www.yollla.uz").replace(/\/+$/, "");
  const ping = indexNowPayload(webappUrl, Deno.env.get("INDEXNOW_KEY"), [`/jobs/${job.id}`]);
  const indexnow = ping ? await submitIndexNow(ping) : "skipped";

  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!botToken) return json({ ok: true, skipped: "no bot token", indexnow });

  const [{ data: category }, { data: channels }] = await Promise.all([
    job.category_id
      ? supa
          .from("job_categories")
          .select("name, banner_url")
          .eq("id", job.category_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // Every active row: the network is a few dozen channels, and the main and
    // region channels carry no category (0101).
    supa
      .from("telegram_channels")
      .select("chat_id, category_id, region")
      .eq("is_active", true),
  ]);

  const target = channelsForJob(channels ?? [], job);
  if (target.length === 0) {
    return json({ ok: true, skipped: "no channel mapped", indexnow });
  }

  const jobUrl = `${webappUrl}/uz/jobs/${job.id}`;
  const salary = salaryText(job.salary_min, job.salary_max, job.currency ?? "UZS");
  const location = [job.region, job.district ?? job.city].filter(Boolean).join(", ");

  const lines = [
    `🆕 <b>${escapeHtml(String(job.title ?? ""))}</b>`,
    company?.name ? `🏢 ${escapeHtml(String(company.name))}` : null,
    location ? `📍 ${escapeHtml(location)}` : null,
    salary ? `💰 ${escapeHtml(salary)}` : null,
    "",
    "👉 Ariza qoldirish uchun havolani bosing:",
  ].filter((l): l is string => l !== null);
  const caption = lines.join("\n");

  const replyMarkup = {
    inline_keyboard: [[{ text: "📲 Ariza qoldirish", url: jobUrl }]],
  };

  let sent = 0;
  for (const channel of target) {
    let delivered = false;
    if (category?.banner_url) {
      const photoRes = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: channel.chat_id,
          photo: category.banner_url,
          caption,
          parse_mode: "HTML",
          reply_markup: replyMarkup,
        }),
      }).catch(() => null);
      delivered = Boolean(photoRes?.ok);
    }
    if (!delivered) {
      const msgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: channel.chat_id,
          text: caption,
          parse_mode: "HTML",
          reply_markup: replyMarkup,
        }),
      }).catch(() => null);
      delivered = Boolean(msgRes?.ok);
    }
    if (delivered) sent++;
  }

  return json({ ok: true, sent, matched: target.length, indexnow });
});
