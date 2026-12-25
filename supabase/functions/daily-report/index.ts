// daily-report — yesterday's numbers to every admin's Telegram, each morning.
//
// Called by the cron (`kick_daily_report()`, migration 0159) with the shared
// secret. A chat that got the day's report is not sent it again, so a second
// call only reaches those the first one could not.
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, EDGE_SHARED_SECRET;
// the bot token comes from the admin panel, else TELEGRAM_BOT_TOKEN.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

import { requireEdgeSecret } from "../_shared/auth.ts";
import { json } from "../_shared/cors.ts";
import { reportDay } from "../_shared/daily-report.ts";
import { readReport, sendReport } from "../_shared/daily-report-send.ts";
import { telegramBotToken } from "../_shared/telegram-bot.ts";

Deno.serve(async (req) => {
  const denied = requireEdgeSecret(req);
  if (denied) return denied;
  const token = await telegramBotToken();
  if (!token) return json({ ok: true, sent: 0, reason: "no bot token" });

  const supa = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const day = reportDay(Date.now());
  const { data: chats, error } = await supa.rpc("daily_report_chats");
  if (error) return json({ ok: false, error: error.message }, 500);
  const { data: done } = await supa.from("daily_report_log").select("chat_id").eq("day", day);
  const had = new Set((done ?? []).map((r: { chat_id: string }) => r.chat_id));
  const waiting = ((chats ?? []) as string[]).filter((c) => !had.has(c));
  if (waiting.length === 0) return json({ ok: true, sent: 0 });

  const report = await readReport(supa, day);
  if (!report) return json({ ok: false, error: "no numbers" }, 500);
  let sent = 0;
  for (const chat of waiting) {
    if (!(await sendReport(token, chat, report))) continue;
    sent++;
    await supa.from("daily_report_log").insert({ day, chat_id: chat });
  }
  return json({ ok: true, sent, waiting: waiting.length });
});
