// One Claude call that returns JSON, shared by generate-job-content and
// parse-resume.
//
// The model always thinks (adaptive thinking cannot be switched off), and it
// does not take a forced `tool_choice`. So the JSON comes from structured
// outputs (`output_config.format`), with the effort level set per call. That
// level is the main control for latency and cost.
//
// The model is chosen in the admin panel (Integratsiyalar, 0111), once for the
// agents and once for the vacancy import (0161). Callers pass the one in use
// (`claudeModel()` in integrations.ts).
//
// Server-side fallbacks are on for Opus and Sonnet (Haiku has none). If the
// model declines a request, the API re-runs it on the model Anthropic
// recommends for that case and returns that answer. A refusal that still comes back (the whole chain declined), a reply
// cut off at max_tokens, or a reply that is not JSON throws. Every caller
// already catches that and falls back to its template or rule-based answer, so
// a user never hits a dead end.
//
// Plain fetch rather than the SDK, like the rest of these Deno functions.

/** The models the admin panel offers, best first. Mirrors claude_model_names(). */
export const CLAUDE_MODELS = [
  "claude-opus-5-6",
  "claude-sonnet-5-6",
  "claude-opus-5-5",
  "claude-sonnet-5-5",
  "claude-haiku-5-5",
] as const;
export type ClaudeModel = (typeof CLAUDE_MODELS)[number];
/** The agents' default, and what an unknown setting reads as. */
export const CLAUDE_MODEL: ClaudeModel = "claude-opus-5-6";
/** The vacancy import's default: over a thousand calls a day (0161). */
export const CLAUDE_IMPORT_MODEL: ClaudeModel = "claude-haiku-5-5";

export function isClaudeModel(v: unknown): v is ClaudeModel {
  return typeof v === "string" && (CLAUDE_MODELS as readonly string[]).includes(v);
}

/** Whether [model] takes server-side fallbacks (Claude Haiku 5.5 does not). */
export function hasServerFallback(model: ClaudeModel): boolean {
  return model !== "claude-haiku-5-5";
}
export const CLAUDE_ENDPOINT = "https://api.anthropic.com/v1/messages";
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export interface ClaudeJsonOptions {
  system: string;
  /** The user turn: plain text, or content blocks (document, image, text). */
  content: string | Record<string, unknown>[];
  /** JSON schema of the reply. Every object needs additionalProperties: false. */
  schema: Record<string, unknown>;
  effort: Effort;
  /** Covers the thinking as well as the reply. */
  maxTokens?: number;
  /** The model in use; the default when left out. */
  model?: ClaudeModel;
  /**
   * Keep the instructions in the API's prompt cache (5 minutes): for a caller
   * that sends the same `system` over and over, like the import. A prompt
   * below the model's minimum length is simply not cached.
   */
  cacheSystem?: boolean;
}

/** The Messages API request body for [opts]. */
export function claudeJsonBody(opts: ClaudeJsonOptions): Record<string, unknown> {
  const model = opts.model ?? CLAUDE_MODEL;
  return {
    model,
    max_tokens: opts.maxTokens ?? 16000,
    system: opts.cacheSystem
      ? [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }]
      : opts.system,
    output_config: {
      effort: opts.effort,
      format: { type: "json_schema", schema: opts.schema },
    },
    ...(hasServerFallback(model) ? { fallbacks: "default" } : {}),
    messages: [{ role: "user", content: opts.content }],
  };
}

/** `schema_enforcement_failed`: the 5.6 models can end a reply that does not fit the schema. */
export type ClaudeReplyProblem = "refusal" | "max_tokens" | "schema_enforcement_failed" | "no_json";

export class ClaudeReplyError extends Error {
  readonly reason: ClaudeReplyProblem;
  constructor(reason: ClaudeReplyProblem) {
    super(`claude: ${reason}`);
    this.reason = reason;
  }
}

/**
 * The JSON object in a Messages API response. Reads the text blocks after the
 * last `fallback` block (the answering model's reply), skipping thinking.
 */
export function readClaudeJson(data: unknown): Record<string, unknown> {
  const msg = (data ?? {}) as Record<string, unknown>;
  if (msg.stop_reason === "refusal") throw new ClaudeReplyError("refusal");
  if (msg.stop_reason === "max_tokens") throw new ClaudeReplyError("max_tokens");
  if (msg.stop_reason === "schema_enforcement_failed") {
    throw new ClaudeReplyError("schema_enforcement_failed");
  }
  const blocks = Array.isArray(msg.content)
    ? (msg.content as Record<string, unknown>[])
    : [];
  let start = 0;
  blocks.forEach((b, i) => {
    if (b?.type === "fallback") start = i + 1;
  });
  const text = blocks
    .slice(start)
    .filter((b) => b?.type === "text" && typeof b.text === "string")
    .map((b) => b.text as string)
    .join("");
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  throw new ClaudeReplyError("no_json");
}

/** Sends [opts] and returns the reply's JSON object; throws on any failure. */
export async function callClaudeJson(
  apiKey: string,
  opts: ClaudeJsonOptions,
  { fetchFn = fetch, timeoutMs = 60_000 }: {
    fetchFn?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = {
    "x-api-key": apiKey,
    "anthropic-version": "2023-06-01",
    "content-type": "application/json",
  };
  if (hasServerFallback(opts.model ?? CLAUDE_MODEL)) headers["anthropic-beta"] = FALLBACK_BETA;
  const resp = await fetchFn(CLAUDE_ENDPOINT, {
    method: "POST",
    headers,
    body: JSON.stringify(claudeJsonBody(opts)),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) {
    throw new Error(`anthropic ${resp.status}: ${await resp.text()}`);
  }
  return readClaudeJson(await resp.json());
}
