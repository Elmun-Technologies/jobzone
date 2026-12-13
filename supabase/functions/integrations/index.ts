// integrations — the admin panel's Integrations page (web /admin/integrations).
//
// POST {}                              → where each key in use comes from
//                                        ("panel", "env" or null)
// POST { "check": "<name>" }           → the same, plus a live check of the
//                                        key in use
// POST { "check": "<name>", "value": "<candidate>" }
//                                      → checks the candidate instead, so the
//                                        page can refuse a wrong key before it
//                                        replaces a working one
//
// Never returns a key. Admins only: a verified user JWT with
// app_metadata.role = 'admin'.
//
// Required secrets: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

import { corsHeaders, json } from "../_shared/cors.ts";
import { requireAdmin } from "../_shared/auth.ts";
import {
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

const NAMES = Object.keys(INTEGRATION_ENV) as IntegrationKey[];

function check(name: IntegrationKey, value: string): Promise<CheckResult> {
  return name === "anthropic_api_key" ? checkAnthropicKey(value) : checkTelegramToken(value);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const body = await req.json().catch(() => ({}));
  const wanted = NAMES.find((n) => n === body?.check) ?? null;
  const candidate = typeof body?.value === "string" ? body.value.trim() : "";

  // The page asks right after a save: read the database, not this worker's
  // minute-old memory.
  forgetIntegrationKeys();

  const sources: Record<string, "panel" | "env" | null> = {};
  let result: CheckResult | null = null;
  for (const name of NAMES) {
    const key = await resolveIntegrationKey(name);
    sources[name] = key.source;
    if (name !== wanted) continue;
    const value = candidate || key.value;
    result = value ? await check(name, value) : { code: "error", detail: "not set" };
  }
  return json({ ok: true, sources, check: wanted ? { name: wanted, ...result } : null });
});
