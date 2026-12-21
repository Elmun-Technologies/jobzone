// screening-agent — the AI screening agent (0121/0123).
//
//   POST {"action":"turn","application_id":…,"text":…}   (the candidate's JWT)
//       One step of the interview, from the web or the app: an empty text
//       starts or resumes it (returns the pending question), otherwise the
//       text is the candidate's answer and the reply is the next question.
//       `done: true` means the interview is over and waits to be scored.
//       Errors: not_found (no screening for this application of yours),
//       not_open (it is not at the interview), unavailable (no Claude key),
//       failed (the model did not answer: resend with an empty text).
//
//   POST {"action":"score"}                                (x-edge-secret)
//       The cron's call (kick_screening_agent, every two minutes): scores the
//       finished interviews, a few per run, for under 50 seconds. A session it
//       fails on is tried again by a later run; after three tries it is
//       completed on its test alone (screening_claim_scoring).
//
// The Telegram bot runs the same interview through _shared/screening-run.ts.
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, EDGE_SHARED_SECRET.
// The Claude key and model come from admin → Integratsiyalar.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { privateResponse } from "../_shared/ai-privacy.ts";
import { corsFor, json } from "../_shared/cors.ts";
import { requireEdgeSecret } from "../_shared/auth.ts";
import { checkRateLimit } from "../_shared/rate-limit.ts";
import { claudeModel, integrationKey } from "../_shared/integrations.ts";
import { interviewTurn, scoreSession } from "../_shared/screening-run.ts";

const RUN_BUDGET_MS = 50_000;
const PER_RUN = 5;

function service(): SupabaseClient {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

async function deps() {
  const apiKey = await integrationKey("anthropic_api_key");
  return apiKey ? { apiKey, model: await claudeModel() } : null;
}

async function score(req: Request): Promise<Response> {
  const denied = requireEdgeSecret(req);
  if (denied) return denied;
  const d = await deps();
  if (!d) return json({ ok: true, skipped: "the Claude API key is not set (admin → Integratsiyalar)" });

  const supa = service();
  const startedAt = Date.now();
  const tally = { scored: 0, failed: 0, skipped: 0 };
  while (Date.now() - startedAt < RUN_BUDGET_MS - 15_000) {
    const { data, error } = await supa.rpc("screening_claim_scoring", { p_limit: PER_RUN });
    if (error) return json({ ok: false, error: "claim_failed", ...tally }, 500);
    const ids = (data ?? []) as string[];
    if (!ids.length) break;
    // Expiry is a workflow deadline, never a substitute for consent.
    const { data: consented, error: consentError } = await supa
      .from("screening_sessions").select("id").in("id", ids)
      .eq("status", "scoring").not("consented_at", "is", null);
    if (consentError) return json({ ok: false, error: "consent_check_failed", ...tally }, 500);
    const allowed = new Set((consented ?? []).map((row) => row.id));
    for (const id of ids) {
      if (!allowed.has(id)) {
        tally.skipped++;
        continue;
      }
      if (Date.now() - startedAt > RUN_BUDGET_MS) break;
      tally[await scoreSession(supa, id, d)]++;
    }
  }
  return json({ ok: true, ...tally, ms: Date.now() - startedAt });
}

async function turn(req: Request, body: Record<string, unknown>): Promise<Response> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return json({ ok: false, error: "unauthorized" }, 401, req);
  const supa = service();
  const { data: who, error: authError } = await supa.auth.getUser(token);
  const userId = who?.user?.id;
  if (authError || !userId) return json({ ok: false, error: "unauthorized" }, 401, req);

  // A person types: twenty answers a minute is far more than anyone needs.
  const rl = checkRateLimit(`screening:${userId}`, 20, 60);
  if (!rl.allowed) {
    return json({ ok: false, error: "rate_limited", retryAfter: rl.retryAfter }, 429, req);
  }

  const applicationId = String(body.application_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(applicationId)) {
    return json({ ok: false, error: "bad_request" }, 400, req);
  }
  const { data: session } = await supa
    .from("screening_sessions")
    .select("id")
    .eq("application_id", applicationId)
    .eq("seeker_id", userId)
    .not("consented_at", "is", null)
    .maybeSingle();
  if (!session) return json({ ok: false, error: "not_found" }, 404, req);

  const result = await interviewTurn(
    supa,
    (session as { id: string }).id,
    typeof body.text === "string" ? body.text : "",
    await deps(),
  );
  if (!result.ok) {
    const status = result.error === "not_open" ? 409 : 503;
    return json(result, status, req);
  }
  return json(result, 200, req);
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsFor(req) });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, req);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "invalid json" }, 400, req);
  }
  if (body?.action === "score") return score(req);
  if (body?.action === "turn") return turn(req, body);
  return json({ ok: false, error: "unknown action" }, 400, req);
}

Deno.serve(async (req) => privateResponse(await handle(req)));
