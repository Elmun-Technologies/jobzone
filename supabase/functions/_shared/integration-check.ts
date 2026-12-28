// integration-check.ts — "does this key work?" for the admin panel's
// Integrations page. Each check makes one real call with the key and reports a
// code the page turns into a sentence; the key itself is never echoed.

import { CLAUDE_ENDPOINT, CLAUDE_MODEL, type ClaudeModel } from "./claude.ts";

export type CheckCode =
  | "ok"
  | "invalid_key" // the service does not accept the key
  | "no_credit" // the key is right, the account cannot pay for a call
  | "no_access" // the key is right, it may not use what we need
  | "rate_limited" // the key is right, the account is over its limit just now
  | "unreachable" // the service did not answer
  | "error"; // anything else; `detail` carries the service's message

export interface CheckResult {
  code: CheckCode;
  /** A short fact for the page: the bot's @username, or the service's error. */
  detail?: string;
}

/** Whether a failed check proves the key itself is wrong (do not save it). */
export function keyIsWrong(r: CheckResult): boolean {
  return r.code === "invalid_key";
}

/** What an Anthropic reply to the probe call means. */
export function anthropicResult(status: number, body: unknown): CheckResult {
  if (status === 200) return { code: "ok" };
  const err = ((body ?? {}) as { error?: { type?: string; message?: string } }).error ?? {};
  const message = String(err.message ?? "").slice(0, 200);
  if (status === 401) return { code: "invalid_key" };
  if (/credit balance|billing|usage limit/i.test(message)) return { code: "no_credit", detail: message };
  if (status === 403 || status === 404) return { code: "no_access", detail: message };
  if (status === 429) return { code: "rate_limited" };
  if (status >= 500) return { code: "unreachable", detail: `HTTP ${status}` };
  return { code: "error", detail: message || `HTTP ${status}` };
}

/**
 * One smallest-possible message on the model the functions use (or the one
 * an admin is about to choose). A models-list
 * call would accept a key whose account has no credit; a real message is the
 * only call that proves the import will run. It costs a fraction of a cent.
 */
export async function checkAnthropicKey(
  apiKey: string,
  fetchFn: typeof fetch = fetch,
  model: ClaudeModel = CLAUDE_MODEL,
): Promise<CheckResult> {
  try {
    const res = await fetchFn(CLAUDE_ENDPOINT, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 64,
        output_config: { effort: "low" },
        messages: [{ role: "user", content: "Reply with the single word: ok" }],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    return anthropicResult(res.status, await res.json().catch(() => null));
  } catch (e) {
    return { code: "unreachable", detail: e instanceof Error ? e.message.slice(0, 120) : undefined };
  }
}

/** What a Telegram getMe reply means. */
export function telegramResult(
  reply: { ok?: boolean; result?: { username?: string }; description?: string; error_code?: number } | null,
): CheckResult {
  if (!reply) return { code: "unreachable" };
  if (reply.ok) {
    return { code: "ok", detail: reply.result?.username ? `@${reply.result.username}` : undefined };
  }
  if (reply.error_code === 401 || reply.error_code === 404) return { code: "invalid_key" };
  if (reply.error_code === 429) return { code: "rate_limited" };
  if (reply.error_code === undefined) return { code: "unreachable", detail: reply.description?.slice(0, 120) };
  return { code: "error", detail: String(reply.description ?? "").slice(0, 200) };
}

export async function checkTelegramToken(
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<CheckResult> {
  try {
    const res = await fetchFn(`https://api.telegram.org/bot${token}/getMe`, {
      signal: AbortSignal.timeout(10_000),
    });
    return telegramResult(await res.json().catch(() => null));
  } catch {
    return { code: "unreachable" };
  }
}
