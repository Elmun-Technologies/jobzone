// integrations.ts — third-party keys the team enters in the admin panel
// (web /admin/integrations, migrations 0111 and 0127).
//
// A key saved in the panel wins. The same key in the function's environment
// stays as a fallback, so a stack configured the old way keeps working and a
// key can be moved into the panel at any time.
//
// The panel's value is read through `integration_secret(name)`, which only the
// service role may call. One read is remembered for a minute per worker, so a
// replaced key is in use everywhere within a minute and a busy function does
// not ask the database on every request.

import { CLAUDE_IMPORT_MODEL, CLAUDE_MODEL, type ClaudeModel, isClaudeModel } from "./claude.ts";

// The keys the edge functions read (a subset of `integration_catalog()`,
// migration 0127; the web app reads the rest itself).
export type IntegrationKey =
  | "anthropic_api_key"
  | "telegram_bot_token"
  | "telegram_gateway_token"
  | "resend_api_key";

/** The environment variable each key falls back to. */
export const INTEGRATION_ENV: Record<IntegrationKey, string> = {
  anthropic_api_key: "ANTHROPIC_API_KEY",
  telegram_bot_token: "TELEGRAM_BOT_TOKEN",
  telegram_gateway_token: "TELEGRAM_GATEWAY_TOKEN",
  resend_api_key: "RESEND_API_KEY",
};

/** The keys the Integrations page can try live (one real call each). */
export const CHECKABLE_KEYS: readonly IntegrationKey[] = [
  "anthropic_api_key",
  "telegram_bot_token",
];

/** Where the key in use came from; null when there is none. */
export type KeySource = "panel" | "env" | null;

export interface ResolvedKey {
  value: string | null;
  source: KeySource;
}

const REMEMBER_MS = 60_000;
// A failed read (database restarting) is retried sooner than a good one.
const REMEMBER_FAILURE_MS = 10_000;

const remembered = new Map<IntegrationKey, { key: ResolvedKey; until: number }>();

/** Drops what is remembered, so the next read asks the database again. */
export function forgetIntegrationKeys(): void {
  remembered.clear();
  rememberedModel.clear();
}

function fromEnv(name: IntegrationKey): string | null {
  const v = (Deno.env.get(INTEGRATION_ENV[name]) ?? "").trim();
  return v || null;
}

/** A database function's answer, called with the service key; undefined on failure. */
export async function serviceRpc(
  fn: string,
  args: Record<string, unknown>,
  fetchFn: typeof fetch = fetch,
): Promise<unknown> {
  const url = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !serviceKey) return undefined;
  try {
    const res = await fetchFn(`${url}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) return undefined;
    return await res.json();
  } catch {
    return undefined;
  }
}

/** The panel's value: a string, null when none is saved, undefined on failure. */
async function fromPanel(
  name: IntegrationKey,
  fetchFn: typeof fetch,
): Promise<string | null | undefined> {
  const value = await serviceRpc("integration_secret", { p_name: name }, fetchFn);
  if (value === undefined) return undefined;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** The key in use and where it came from. */
export async function resolveIntegrationKey(
  name: IntegrationKey,
  { fetchFn = fetch, now = Date.now }: { fetchFn?: typeof fetch; now?: () => number } = {},
): Promise<ResolvedKey> {
  const hit = remembered.get(name);
  if (hit && hit.until > now()) return hit.key;

  const panel = await fromPanel(name, fetchFn);
  const env = fromEnv(name);
  const key: ResolvedKey = panel
    ? { value: panel, source: "panel" }
    : env
    ? { value: env, source: "env" }
    : { value: null, source: null };
  remembered.set(name, {
    key,
    until: now() + (panel === undefined ? REMEMBER_FAILURE_MS : REMEMBER_MS),
  });
  return key;
}

/** The key in use, or null when it is set nowhere. */
export async function integrationKey(name: IntegrationKey): Promise<string | null> {
  return (await resolveIntegrationKey(name)).value;
}

/** What a model is chosen for (0161): the agents, or the vacancy import. */
export type ClaudeUse = "agents" | "import";
const rememberedModel = new Map<ClaudeUse, { model: ClaudeModel; until: number }>();

/**
 * The Claude model chosen in the panel for [use] (`claude_model(p_use)`),
 * remembered for a minute like the keys. The default when nothing (or nothing
 * known) is set, or when the database cannot be asked.
 */
export async function claudeModel(
  { use = "agents", fetchFn = fetch, now = Date.now }: {
    use?: ClaudeUse;
    fetchFn?: typeof fetch;
    now?: () => number;
  } = {},
): Promise<ClaudeModel> {
  const hit = rememberedModel.get(use);
  if (hit && hit.until > now()) return hit.model;
  const value = await serviceRpc("claude_model", { p_use: use }, fetchFn);
  const fallback = use === "import" ? CLAUDE_IMPORT_MODEL : CLAUDE_MODEL;
  const model = isClaudeModel(value) ? value : fallback;
  rememberedModel.set(use, {
    model,
    until: now() + (value === undefined ? REMEMBER_FAILURE_MS : REMEMBER_MS),
  });
  return model;
}
