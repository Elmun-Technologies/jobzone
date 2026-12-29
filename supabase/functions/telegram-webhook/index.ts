// telegram-webhook — every update Telegram sends the Yolla bot.
//
//   message "/start <token>"  links a Telegram chat to a Yolla profile, then
//                             confirms in-chat; "/start" alone greets;
//   message (private, text)   the employer bot (0113): Claude reads the text
//                             into a vacancy draft and the bot answers with
//                             the draft card (_shared/employer-bot.ts);
//   message (interview)       a candidate whose linked account has an open
//                             AI screening interview (0121/0123): the text is
//                             their answer and the agent asks the next
//                             question (_shared/screening-run.ts); "/suhbat"
//                             starts or resumes it;
//   message "/ulash", contact links the chat to the Yolla account whose
//                             confirmed phone the user shares (own contact
//                             only);
//   message "/hisobot"        an admin's linked chat: yesterday's report, or
//                             today's so far with "bugun" (0159);
//   callback_query            a draft card's buttons: publish, cancel;
//   my_chat_member (channel)  the bot was made an admin of a channel, lost a
//                             right or was removed: `telegram_channel_seen()`
//                             (0108) files the channel for the admin panel as
//                             pending, or switches off the rows of a channel
//                             the bot can no longer post to.
//
// Telegram gets its 200 at once; the work (a model call can take seconds)
// runs on as a background task (EdgeRuntime.waitUntil).
//
// Telegram is pointed here by ensureTelegramWebhook() (_shared/telegram-bot.ts)
// from the hourly digest and the admin panel; nobody runs setWebhook by hand.
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN
// Optional: TELEGRAM_WEBHOOK_SECRET (derived from the bot token when unset),
// WEBAPP_URL (links; default https://www.yollla.uz). The Claude key and model
// come from admin → Integratsiyalar (_shared/integrations.ts).

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireTelegramSecret } from "../_shared/auth.ts";
import { telegramBotToken, tgCall } from "../_shared/telegram-bot.ts";
import { callClaudeJson } from "../_shared/claude.ts";
import { claudeModel, integrationKey } from "../_shared/integrations.ts";
import { checkRateLimit } from "../_shared/rate-limit.ts";
import { escapeHtml } from "../_shared/channel-post-text.ts";
import { interviewTurn } from "../_shared/screening-run.ts";
import { screeningLang, SCREENING_TEXT } from "../_shared/screening-agent.ts";
import {
  BOT_SYSTEM,
  type BotLang,
  botLang,
  botPrompt,
  botSchema,
  cardState,
  DRAFT_EDIT_WINDOW_MIN,
  draftCard,
  draftKeyboard,
  draftMissing,
  inviteUrl,
  isOwnContact,
  jobUrl,
  missingLabel,
  type Missing,
  parseCallback,
  parseCommand,
  payUrl,
  readBotReply,
  READS_PER_HOUR,
  TEXT,
  type Vacancy,
} from "../_shared/employer-bot.ts";
import { onReportCommand } from "../_shared/daily-report-send.ts";

function client(): SupabaseClient {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
}

function webappUrl(): string {
  return (Deno.env.get("WEBAPP_URL") ?? "https://www.yollla.uz").replace(/\/+$/, "");
}

// deno-lint-ignore no-explicit-any
async function onChannelMember(update: any): Promise<void> {
  const chat = update?.chat;
  const member = update?.new_chat_member;
  if (chat?.type !== "channel" || !member?.status) return;

  const { data: result } = await client().rpc("telegram_channel_seen", {
    p_chat_id: String(chat.id),
    p_title: typeof chat.title === "string" ? chat.title : null,
    p_username: typeof chat.username === "string" ? chat.username : null,
    p_status: String(member.status),
    p_can_post: member.can_post_messages === true,
  });

  // Tell whoever added the bot what happens next. The bot can write to them
  // only if they have started it once; otherwise this fails quietly.
  const token = await telegramBotToken();
  const fromId = update?.from?.id;
  if (result !== "registered" || !token || !fromId) return;
  const title = typeof chat.title === "string" ? chat.title : "";
  await tgCall(token, "sendMessage", {
    chat_id: fromId,
    text:
      `✅ «${title}» Yolla kanallar tarmogʻiga qoʻshildi. Administrator soha va viloyatni ` +
      `tanlagach, vakansiyalar shu kanalga avtomatik chiqa boshlaydi.\n\n` +
      `✅ «${title}» добавлен в сеть каналов Yolla. Как только администратор выберет сферу ` +
      `и регион, вакансии начнут публиковаться в канале автоматически.`,
  });
}

/** Sends an HTML message; `buttons` is an inline keyboard or a reply keyboard. */
async function say(
  token: string,
  chatId: number | string,
  text: string,
  markup?: Record<string, unknown>,
): Promise<void> {
  await tgCall(token, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    ...(markup ? { reply_markup: markup } : {}),
  });
}

function urlButton(text: string, url: string) {
  return { inline_keyboard: [[{ text, url }]] };
}

interface Category {
  id: string;
  slug: string;
}

async function categories(supa: SupabaseClient): Promise<Category[]> {
  const { data } = await supa.from("job_categories").select("id, slug, is_active");
  return (data ?? [])
    .filter((c: { is_active?: boolean }) => c.is_active !== false)
    .map((c: { id: string; slug: string }) => ({ id: c.id, slug: c.slug }));
}

function categoryId(cats: Category[], slug: string | null): string | null {
  return cats.find((c) => c.slug === slug)?.id ?? null;
}

async function onStart(token: string, chatId: number, arg: string, lang: BotLang, username: unknown) {
  if (!arg) {
    await say(token, chatId, TEXT[lang].welcome);
    return;
  }
  if (arg.length > 64) return;
  // Atomically consume the unexpired one-time token and bind (or re-bind)
  // `telegram_chat_id` without failing on stale links from a prior profile.
  const { data: linked, error } = await client().rpc("complete_telegram_link", {
    p_token: arg,
    p_chat_id: String(chatId),
    p_username: typeof username === "string" ? username : null,
  });
  if (error || linked !== true) {
    await say(token, chatId, error ? TEXT[lang].readFailed : TEXT[lang].linkExpired);
    return;
  }
  await say(token, chatId, TEXT[lang].linkedStart);
}

async function askForContact(token: string, chatId: number, lang: BotLang) {
  await say(token, chatId, TEXT[lang].shareAsk, {
    keyboard: [[{ text: TEXT[lang].shareButton, request_contact: true }]],
    resize_keyboard: true,
    one_time_keyboard: true,
  });
}

// deno-lint-ignore no-explicit-any
async function onContact(token: string, msg: any, lang: BotLang) {
  const chatId = msg.chat.id;
  const removeKeyboard = { remove_keyboard: true };
  if (!isOwnContact(msg.contact, msg.from?.id)) {
    await say(token, chatId, TEXT[lang].shareOwn, removeKeyboard);
    return;
  }
  const { data } = await client().rpc("telegram_link_by_phone", {
    p_chat_id: String(chatId),
    p_phone: String(msg.contact.phone_number),
    p_username: typeof msg.from?.username === "string" ? msg.from.username : null,
  });
  await say(token, chatId, data === "linked" ? TEXT[lang].linked : TEXT[lang].noAccount, removeKeyboard);
}

interface DraftRow {
  id: string;
  vacancy: Vacancy;
  source_text: string;
  reads: number;
}

// deno-lint-ignore no-explicit-any
async function onVacancyText(token: string, msg: any, text: string, lang: BotLang) {
  const chatId = msg.chat.id;
  const chat = String(chatId);
  const supa = client();
  const t = TEXT[lang];

  const apiKey = await integrationKey("anthropic_api_key");
  if (!apiKey) {
    await say(token, chatId, t.unavailable, urlButton(t.postOnSite, `${webappUrl()}/${lang}/employer/jobs/new`));
    return;
  }

  // Each message is a model call: a chat gets a fair share an hour.
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { data: recent } = await supa
    .from("telegram_job_drafts")
    .select("reads")
    .eq("chat_id", chat)
    .gte("updated_at", hourAgo)
    .limit(100);
  const reads = (recent ?? []).reduce((n: number, r: { reads?: number }) => n + (r.reads ?? 1), 0);
  if (reads >= READS_PER_HOUR) {
    await say(token, chatId, t.rateLimited);
    return;
  }

  await tgCall(token, "sendChatAction", { chat_id: chatId, action: "typing" });

  const editSince = new Date(Date.now() - DRAFT_EDIT_WINDOW_MIN * 60_000).toISOString();
  const { data: open } = await supa
    .from("telegram_job_drafts")
    .select("id, vacancy, source_text, reads")
    .eq("chat_id", chat)
    .eq("status", "pending")
    .gte("updated_at", editSince)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const draft = (open as DraftRow | null) ?? null;
  const cats = await categories(supa);
  const slugs = cats.map((c) => c.slug);

  let reply: ReturnType<typeof readBotReply>;
  try {
    const out = await callClaudeJson(apiKey, {
      model: await claudeModel(),
      system: BOT_SYSTEM,
      content: botPrompt(text, draft?.vacancy ?? null),
      schema: botSchema(slugs),
      effort: "low",
      maxTokens: 6000,
    }, { timeoutMs: 45_000 });
    reply = readBotReply(out, text);
  } catch (e) {
    console.error("employer-bot: read failed", e instanceof Error ? e.message : e);
    await say(token, chatId, t.readFailed);
    return;
  }
  if (!reply.vacancy) {
    await say(token, chatId, t.notVacancy);
    return;
  }

  const vacancy = reply.vacancy;
  const updated = reply.action === "update" && draft !== null;
  let draftId: string;
  if (updated) {
    draftId = draft!.id;
    await supa
      .from("telegram_job_drafts")
      .update({
        vacancy,
        source_text: `${draft!.source_text}\n\n${text}`.slice(-8000),
        reads: (draft!.reads ?? 1) + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", draftId)
      .eq("status", "pending");
  } else {
    // A new vacancy replaces whatever draft was open in this chat.
    await supa
      .from("telegram_job_drafts")
      .update({ status: "cancelled", decided_at: new Date().toISOString() })
      .eq("chat_id", chat)
      .eq("status", "pending");
    const { data: row, error } = await supa
      .from("telegram_job_drafts")
      .insert({ chat_id: chat, source_text: text.slice(0, 8000), vacancy })
      .select("id")
      .single();
    if (error || !row) {
      console.error("employer-bot: draft not saved", error?.message);
      await say(token, chatId, t.readFailed);
      return;
    }
    draftId = (row as { id: string }).id;
  }

  const { data: account } = await supa.rpc("telegram_bot_account", { p_chat_id: chat });
  const missing = draftMissing(vacancy, slugs);
  const state = cardState(account as Record<string, unknown> | null, missing);
  const formUrl = inviteUrl(webappUrl(), lang, vacancy, categoryId(cats, vacancy.category));
  await say(
    token,
    chatId,
    draftCard(vacancy, lang, state, missing, updated),
    draftKeyboard(draftId, lang, state, formUrl),
  );
}

/** The open interview of the account this chat is linked to, if any. */
async function openInterview(chatId: number): Promise<{ id: string; lang: "uz" | "ru" } | null> {
  const supa = client();
  const { data: link } = await supa
    .from("telegram_links")
    .select("profile_id")
    .eq("telegram_chat_id", String(chatId))
    .maybeSingle();
  const profileId = (link as { profile_id?: string } | null)?.profile_id;
  if (!profileId) return null;
  const { data } = await supa
    .from("screening_sessions")
    .select("id, lang")
    .eq("seeker_id", profileId)
    .eq("status", "interview")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = data as { id: string; lang: string } | null;
  return row ? { id: row.id, lang: screeningLang(row.lang) } : null;
}

/** One interview step in the chat: [text] is the answer, "" starts or resumes. */
async function onInterview(
  token: string,
  chatId: number,
  session: { id: string; lang: "uz" | "ru" },
  text: string,
): Promise<void> {
  const t = SCREENING_TEXT[session.lang];
  if (!checkRateLimit(`screening-tg:${chatId}`, 20, 60).allowed) {
    await say(token, chatId, t.rateLimited);
    return;
  }
  await tgCall(token, "sendChatAction", { chat_id: chatId, action: "typing" });
  const apiKey = await integrationKey("anthropic_api_key");
  const result = await interviewTurn(
    client(),
    session.id,
    text,
    apiKey ? { apiKey, model: await claudeModel() } : null,
  );
  if (!result.ok) {
    await say(token, chatId, result.error === "not_open" ? t.noInterview : result.error === "unavailable" ? t.unavailable : t.failed);
    return;
  }
  await say(token, chatId, escapeHtml(result.reply));
}

// deno-lint-ignore no-explicit-any
async function onMessage(msg: any): Promise<void> {
  const chatId = msg?.chat?.id;
  if (!chatId || msg?.chat?.type !== "private") return;
  const token = await telegramBotToken();
  if (!token) return;
  const lang = botLang(msg?.from?.language_code);

  if (msg.contact) {
    await onContact(token, msg, lang);
    return;
  }
  const text: string = typeof msg.text === "string"
    ? msg.text.trim()
    : typeof msg.caption === "string"
    ? msg.caption.trim()
    : "";
  const cmd = text ? parseCommand(text) : null;
  // A candidate in an AI screening interview: their messages are answers.
  // Commands other than /suhbat keep their usual meaning.
  if (!cmd || cmd.command === "suhbat" || cmd.command === "interview") {
    const session = await openInterview(chatId);
    if (session) {
      if (!text) await say(token, chatId, SCREENING_TEXT[session.lang].textOnly);
      else await onInterview(token, chatId, session, cmd ? "" : text);
      return;
    }
    if (cmd) {
      await say(token, chatId, SCREENING_TEXT[lang].noInterview);
      return;
    }
  }
  if (!text) {
    await say(token, chatId, TEXT[lang].textOnly);
    return;
  }

  if (cmd) {
    if (cmd.command === "start") await onStart(token, chatId, cmd.arg, lang, msg?.chat?.username);
    else if (cmd.command === "ulash" || cmd.command === "link") await askForContact(token, chatId, lang);
    else if (cmd.command === "hisobot" && (await onReportCommand(client(), token, chatId, cmd.arg))) return;
    else await say(token, chatId, TEXT[lang].help);
    return;
  }
  await onVacancyText(token, msg, text, lang);
}

// deno-lint-ignore no-explicit-any
async function onCallback(cq: any): Promise<void> {
  const token = await telegramBotToken();
  if (!token) return;
  const answer = (text?: string) =>
    tgCall(token, "answerCallbackQuery", { callback_query_id: cq.id, ...(text ? { text } : {}) });
  const press = parseCallback(cq?.data);
  const chatId = cq?.message?.chat?.id;
  const messageId = cq?.message?.message_id;
  if (!press || !chatId) {
    await answer();
    return;
  }
  const lang = botLang(cq?.from?.language_code);
  const t = TEXT[lang];
  const supa = client();
  const chat = String(chatId);
  const dropButtons = () =>
    tgCall(token, "editMessageReplyMarkup", {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: { inline_keyboard: [] },
    });

  if (press.kind === "del") {
    await supa
      .from("telegram_job_drafts")
      .update({ status: "cancelled", decided_at: new Date().toISOString() })
      .eq("id", press.draftId)
      .eq("chat_id", chat)
      .eq("status", "pending");
    await answer(t.cancelled);
    await dropButtons();
    return;
  }

  const { data, error } = await supa.rpc("telegram_bot_publish", {
    p_draft_id: press.draftId,
    p_chat_id: chat,
  });
  const result = (data ?? {}) as { status?: string; job_id?: string; missing?: Missing[] };
  if (error) console.error("employer-bot: publish failed", error.message);
  const status = error ? "error" : result.status;

  if (status === "published" && result.job_id) {
    await answer();
    await dropButtons();
    await say(token, chatId, t.published, urlButton(t.openJob, jobUrl(webappUrl(), lang, result.job_id)));
    return;
  }
  if (status === "payment" && result.job_id) {
    await answer();
    await dropButtons();
    await say(token, chatId, t.payment, urlButton(t.pay, payUrl(webappUrl(), lang, result.job_id)));
    return;
  }
  if (status === "already") {
    await answer(t.already);
    await dropButtons();
    return;
  }
  if (status === "gone") {
    await answer(t.gone);
    await dropButtons();
    return;
  }
  if (status === "incomplete") {
    await answer(t.incomplete(missingLabel(result.missing ?? [], lang)));
    return;
  }

  // not_linked, no_company, blocked, error: the web form is the way on.
  await answer();
  const { data: row } = await supa
    .from("telegram_job_drafts")
    .select("vacancy")
    .eq("id", press.draftId)
    .eq("chat_id", chat)
    .maybeSingle();
  const vacancy = (row as { vacancy: Vacancy } | null)?.vacancy;
  const cats = vacancy ? await categories(supa) : [];
  const formUrl = vacancy
    ? inviteUrl(webappUrl(), lang, vacancy, categoryId(cats, vacancy.category))
    : `${webappUrl()}/${lang}/employer/jobs/new`;
  if (status === "blocked") {
    await dropButtons();
    await say(token, chatId, t.readyBlocked);
    return;
  }
  const text = status === "no_company"
    ? t.readyNoCompany
    : status === "not_linked"
    ? t.notLinked
    : t.error;
  await say(token, chatId, text, urlButton(t.postOnSite, formUrl));
}

// deno-lint-ignore no-explicit-any
async function handle(update: any): Promise<void> {
  try {
    if (update?.my_chat_member) await onChannelMember(update.my_chat_member);
    else if (update?.callback_query) await onCallback(update.callback_query);
    else if (update?.message) await onMessage(update.message);
  } catch (e) {
    console.error("telegram-webhook", e);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  const denied = await requireTelegramSecret(req);
  if (denied) return denied;

  const update = await req.json().catch(() => ({}));
  // Always answer 200, and at once: a non-2xx or a slow answer makes Telegram
  // resend the update and hold back every update after it.
  const work = handle(update);
  // deno-lint-ignore no-explicit-any
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime && typeof runtime.waitUntil === "function") runtime.waitUntil(work);
  else await work;
  return json({ ok: true });
});
