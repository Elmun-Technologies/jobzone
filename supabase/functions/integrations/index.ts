// integrations — the admin panel's Integrations page (web /admin/integrations).
//
// POST {}                              → where each key the edge functions
//                                        use comes from ("panel", "env" or
//                                        null)
// POST { "check": "<name>" }           → the same, plus a live check of the
//                                        key in use (Claude key, bot token)
// POST { "check": "<name>", "value": "<candidate>" }
//                                      → checks the candidate instead, so the
//                                        page can refuse a wrong key before it
//                                        replaces a working one
// POST { "check": "anthropic_api_key", "model": "<id>" }
//                                      → checks the key on that model, before
//                                        the page switches every AI feature
//                                        to it
//
// Every answer also says which Claude model is in use ("model").
//
// Never returns a key. Admins only: a verified user JWT with
// app_metadata.role = 'admin'.
//
// Required secrets: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

import { corsHeaders, json } from "../_shared/cors.ts";
import { requireAdmin } from "../_shared/auth.ts";
import { isClaudeModel } from "../_shared/claude.ts";
import {
  CHECKABLE_KEYS,
  claudeModel,
  forgetIntegrationKeys,
  INTEGRATION_ENV,
  type IntegrationKey,
  resolveIntegrationKey,
} from "../_shared/integrations.ts";
import {
  checkAnthropicKey,
  type CheckResult,
  checkTelegramToken,
} from "../_shared/integration-check.ts";
import { rememberBotUsername } from "../_shared/telegram-bot.ts";

const NAMES = Object.keys(INTEGRATION_ENV) as IntegrationKey[];

function check(name: IntegrationKey, value: string, model: string | null): Promise<CheckResult> {
  if (name === "telegram_bot_token") return checkTelegramToken(value);
  if (name !== "anthropic_api_key") {
    const none: CheckResult = { code: "error", detail: "no check" };
    return Promise.resolve(none);
  }
  return isClaudeModel(model) ? checkAnthropicKey(value, fetch, model) : checkAnthropicKey(value);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const body = await req.json().catch(() => ({}));
  // Only the keys with a live check; the rest are reported by source alone.
  const wanted = CHECKABLE_KEYS.find((n) => n === body?.check) ?? null;
  const candidate = typeof body?.value === "string" ? body.value.trim() : "";
  const askedModel = isClaudeModel(body?.model) ? body.model : null;

  // The page asks right after a save: read the database, not this worker's
  // minute-old memory.
  forgetIntegrationKeys();

  const model = await claudeModel();
  const sources: Record<string, "panel" | "env" | null> = {};
  let result: CheckResult | null = null;
  for (const name of NAMES) {
    const key = await resolveIntegrationKey(name);
    sources[name] = key.source;
    if (name !== wanted) continue;
    const value = candidate || key.value;
    result = value ? await check(name, value, askedModel ?? model) : { code: "error", detail: "not set" };
    // The saved bot token was just checked: keep the web's t.me link in step
    // with it (0116), without waiting for the hourly webhook check.
    if (name === "telegram_bot_token" && !candidate) {
      if (!key.value) await rememberBotUsername("");
      else if (result.code === "ok") await rememberBotUsername(key.value);
    }
  }
  return json({ ok: true, sources, model, check: wanted ? { name: wanted, ...result } : null });
});
