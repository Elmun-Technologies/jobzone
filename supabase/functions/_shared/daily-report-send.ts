// daily-report-send.ts — reads a day's numbers and sends the report to one
// chat. Used by the cron's function and by /hisobot in the bot.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

import { type DailyReport, dailyReportMessage, reportDay } from "./daily-report.ts";
import { tgCall } from "./telegram-bot.ts";

export function siteUrl(): string {
  return (Deno.env.get("WEBAPP_URL") ?? "https://www.yollla.uz").replace(/\/+$/, "");
}

export async function readReport(supa: SupabaseClient, day: string): Promise<DailyReport | null> {
  const { data, error } = await supa.rpc("daily_report", { p_day: day });
  if (error) console.error("daily_report failed", error.message);
  return error ? null : (data as DailyReport | null);
}

export async function sendReport(
  token: string,
  chatId: string | number,
  report: DailyReport,
  today = false,
): Promise<boolean> {
  const { text, buttons } = dailyReportMessage(report, siteUrl(), { today });
  const res = await tgCall(token, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: buttons },
  });
  if (!res.ok) console.error("daily report not sent", res.error_code, res.description);
  return res.ok;
}

/** /hisobot: yesterday's report, or today's so far with "bugun". Only in a
 * chat linked to an admin account; false = this chat is not one. */
export async function onReportCommand(
  supa: SupabaseClient,
  token: string,
  chatId: string | number,
  arg: string,
): Promise<boolean> {
  const { data } = await supa.rpc("daily_report_chats", { p_chat: String(chatId) });
  if (!Array.isArray(data) || data.length === 0) return false;
  const today = /^(bugun|today|сегодня)$/i.test(arg.trim());
  const report = await readReport(supa, reportDay(Date.now(), today ? 0 : 1));
  if (!report || !(await sendReport(token, chatId, report, today)))
    await tgCall(token, "sendMessage", {
      chat_id: chatId,
      text: "Hisobotni tayyorlab boʻlmadi. Birozdan keyin qayta urinib koʻring.",
    });
  return true;
}
