// resume-agent — writes a seeker's résumé with them.
//
//   POST (the seeker's JWT)
//   { "aiConsent": true, "locale": "uz",
//     "draft": {…}, "messages": [{ "role": "agent" | "person", "text": … }],
//     "fileBase64": …, "mimeType": … }        file only on the first step
//
//   → { available: true, draft, question, options, done, fullName? }
//   → { available: false, reason }  no key, file it cannot read, daily limit
//       (`limit`), or the model did not answer: the page keeps what it has and
//       offers the ordinary form.
//
// One request is one step and nothing is stored: the résumé and the talk live
// on the page (rules and checks: _shared/resume-agent.ts). What a person may
// spend in a day is counted by resume_agent_take() (0154). The Claude key and
// model come from admin → Integratsiyalar.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { privateResponse } from "../_shared/ai-privacy.ts";
import { callClaudeJson } from "../_shared/claude.ts";
import { corsFor, json } from "../_shared/cors.ts";
import { claudeModel, integrationKey } from "../_shared/integrations.ts";
import { checkRateLimit } from "../_shared/rate-limit.ts";
import {
  agentLang, agentSchema, applyReply, cleanDraft, cleanMessages, systemPrompt, turnContent,
} from "../_shared/resume-agent.ts";
import { validResumeFile } from "../_shared/resume-file.ts";

const MAX_BODY = 14_500_000;

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsFor(req) });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, req);

  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "service not configured" }, 503, req);
  if (!token) return json({ error: "unauthorized" }, 401, req);
  const supa = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: who, error: authError } = await supa.auth.getUser(token);
  const userId = who?.user?.id;
  if (authError || !userId) return json({ error: "unauthorized" }, 401, req);

  const rl = checkRateLimit(`resume-agent:${userId}`, 15, 60);
  if (!rl.allowed) return json({ error: "rate_limited", retryAfter: rl.retryAfter }, 429, req);

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ available: false, reason: "file_too_large" }, 200, req);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "invalid json" }, 400, req);
  }
  if (body?.aiConsent !== true) return json({ available: false, reason: "consent_required" }, 403, req);

  const file = typeof body.fileBase64 === "string" ? body.fileBase64 : "";
  const mime = typeof body.mimeType === "string" ? body.mimeType : "";
  if (file && !validResumeFile(file, mime)) return json({ available: false, reason: "unsupported_type" }, 200, req);

  const apiKey = await integrationKey("anthropic_api_key");
  if (!apiKey) return json({ available: false, reason: "unavailable" }, 200, req);

  const { data: allowed, error: takeError } = await supa.rpc("resume_agent_take", {
    p_profile: userId, p_file: file !== "",
  });
  if (takeError) return json({ available: false, reason: "unavailable" }, 200, req);
  if (allowed !== true) return json({ available: false, reason: "limit" }, 200, req);

  const lang = agentLang(body.locale);
  const draft = cleanDraft(body.draft);
  const messages = cleanMessages(body.messages);
  const asked = messages.filter((m) => m.role === "agent").length;
  const source = { type: "base64", media_type: mime, data: file };
  const task = turnContent(draft, messages, file !== "");
  try {
    const reply = await callClaudeJson(apiKey, {
      model: await claudeModel(),
      system: systemPrompt(lang, file !== "", asked),
      content: file
        ? [{ type: mime === "application/pdf" ? "document" : "image", source }, { type: "text", text: task }]
        : task,
      schema: agentSchema,
      effort: file ? "medium" : "low",
    }, { timeoutMs: file ? 120_000 : 55_000 });
    const said = file ? null : messages.filter((m) => m.role === "person").map((m) => m.text).join("\n");
    return json({ available: true, ...applyReply(draft, reply, said, asked) }, 200, req);
  } catch (e) {
    // Never the content: the message holds a status or a reason only.
    console.error("resume-agent failed", e instanceof Error ? e.message.slice(0, 80) : "");
    return json({ available: false, reason: "provider_error" }, 200, req);
  }
}

Deno.serve(async (req) => privateResponse(await handle(req)));
