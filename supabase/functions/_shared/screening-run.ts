// screening-run.ts — runs the AI screening agent against the database
// (0121/0123). Shared by the `screening-agent` function (web and the cron)
// and the Telegram bot, so an interview goes the same way wherever the
// candidate answers.
//
// Every write goes through the service-role functions of 0121/0123:
// screening_record_turn, screening_finish_interview, screening_complete.
// The prompts and checks live in screening-agent.ts.

import { callClaudeJson, type ClaudeModel } from "./claude.ts";
import {
  type AgentContext,
  cleanAnswer,
  interviewPrompt,
  interviewSchema,
  interviewSystem,
  pendingQuestion,
  readFit,
  readInterviewReply,
  readVerdict,
  screeningLang,
  scoringPrompt,
  scoringSchema,
  scoringSystem,
} from "./screening-agent.ts";

/** The part of a Supabase client this file uses (a fake in the tests). */
export interface RpcClient {
  // deno-lint-ignore no-explicit-any
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: any; error: any }>;
}

export interface AgentDeps {
  apiKey: string;
  model: ClaudeModel;
  /** callClaudeJson, replaced in the tests. */
  call?: typeof callClaudeJson;
}

export type TurnResult =
  | { ok: true; reply: string; done: boolean; lang: "uz" | "ru" }
  | { ok: false; error: "not_open" | "unavailable" | "failed" };

export async function loadContext(supa: RpcClient, sessionId: string): Promise<AgentContext | null> {
  const { data, error } = await supa.rpc("screening_agent_context", { p_session: sessionId });
  if (error || !data) return null;
  const ctx = data as AgentContext;
  ctx.lang = screeningLang(ctx.lang);
  ctx.transcript = Array.isArray(ctx.transcript) ? ctx.transcript : [];
  ctx.track.competencies = Array.isArray(ctx.track?.competencies) ? ctx.track.competencies : [];
  ctx.track.guide = Array.isArray(ctx.track?.guide) ? ctx.track.guide : [];
  ctx.requirements = Array.isArray(ctx.requirements) ? ctx.requirements : [];
  return ctx;
}

/**
 * One step of the interview. An empty [text] starts or resumes it: the
 * pending question is repeated, or the first one asked. Otherwise [text] is
 * the candidate's answer: it is recorded, then the agent's next message.
 * With no Claude key the answer is still kept, and the next call goes on.
 */
export async function interviewTurn(
  supa: RpcClient,
  sessionId: string,
  text: string,
  deps: AgentDeps | null,
): Promise<TurnResult> {
  const ctx = await loadContext(supa, sessionId);
  if (!ctx || ctx.status !== "interview") return { ok: false, error: "not_open" };

  const answer = cleanAnswer(text);
  if (!answer) {
    const pending = pendingQuestion(ctx.transcript);
    if (pending) return { ok: true, reply: pending, done: false, lang: ctx.lang };
  } else if (lastCandidateSaid(ctx, answer)) {
    // A resend after a failed turn: the answer is already in the transcript.
  } else {
    const { error } = await supa.rpc("screening_record_turn", {
      p_session: sessionId,
      p_role: "candidate",
      p_text: answer,
    });
    if (error) {
      // The transcript is full: what is there is the interview.
      if (String(error.message ?? "").includes("transcript_full")) {
        await supa.rpc("screening_finish_interview", { p_session: sessionId });
        return { ok: true, reply: closing(ctx), done: true, lang: ctx.lang };
      }
      return { ok: false, error: "not_open" };
    }
    ctx.transcript = [...ctx.transcript, { role: "candidate", text: answer }];
  }

  if (!deps?.apiKey) return { ok: false, error: "unavailable" };
  let reply: { reply: string; done: boolean };
  try {
    const raw = await (deps.call ?? callClaudeJson)(deps.apiKey, {
      model: deps.model,
      system: interviewSystem(ctx),
      content: interviewPrompt(ctx),
      schema: interviewSchema,
      // A chat turn: the candidate is waiting for the next question.
      effort: "low",
      maxTokens: 4000,
    }, { timeoutMs: 40_000 });
    reply = readInterviewReply(raw, ctx);
  } catch {
    console.error("screening interview turn failed");
    return { ok: false, error: "failed" };
  }

  const { error } = await supa.rpc("screening_record_turn", {
    p_session: sessionId,
    p_role: "agent",
    p_text: reply.reply,
  });
  if (error && !String(error.message ?? "").includes("transcript_full")) {
    return { ok: false, error: "not_open" };
  }
  if (reply.done || error) {
    await supa.rpc("screening_finish_interview", { p_session: sessionId });
  }
  return { ok: true, reply: reply.reply, done: reply.done || !!error, lang: ctx.lang };
}

function lastCandidateSaid(ctx: AgentContext, answer: string): boolean {
  const last = ctx.transcript[ctx.transcript.length - 1];
  return !!last && last.role === "candidate" && last.text === answer;
}

function closing(ctx: AgentContext): string {
  return readInterviewReply({ reply: "", done: true }, ctx).reply;
}

export type ScoreResult = "scored" | "skipped" | "failed";

/** Scores one finished interview; a failure leaves it for the next run. */
export async function scoreSession(
  supa: RpcClient,
  sessionId: string,
  deps: AgentDeps,
): Promise<ScoreResult> {
  const ctx = await loadContext(supa, sessionId);
  if (!ctx || ctx.status !== "scoring") return "skipped";
  try {
    const raw = await (deps.call ?? callClaudeJson)(deps.apiKey, {
      model: deps.model,
      system: scoringSystem(ctx),
      content: scoringPrompt(ctx),
      schema: scoringSchema(ctx.track.competencies, ctx.requirements),
      effort: "medium",
      maxTokens: 8000,
    }, { timeoutMs: 45_000 });
    const verdict = readVerdict(raw, ctx.track.competencies);
    if (ctx.requirements?.length) {
      // First: completing reads it for the recommendation.
      const saved = await supa.rpc("screening_save_fit", {
        p_session: sessionId,
        p_fit: readFit(raw, ctx.requirements),
      });
      if (saved.error) throw new Error(saved.error.message);
    }
    const { error } = await supa.rpc("screening_complete", {
      p_session: sessionId,
      p_scores: verdict.scores,
      p_summary: verdict.summary,
      p_flags: verdict.flags,
    });
    if (error) throw new Error(error.message);
    return "scored";
  } catch {
    console.error("screening scoring failed");
    return "failed";
  }
}
