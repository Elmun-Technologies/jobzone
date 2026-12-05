// parse-resume — reads an uploaded CV (PDF or image) and returns structured
// profile fields, so a seeker can auto-fill their Yolla profile from a résumé
// instead of typing everything by hand.
//
// Claude reads the document natively (PDF document block / image block) and is
// forced to emit one tool call with the parsed sections. Requires a Supabase
// JWT (config.toml — not in the verify_jwt=false list). When ANTHROPIC_API_KEY
// isn't set the endpoint returns { available: false } so the client falls back
// to manual entry rather than erroring.
//
// Optional function secrets:
//   ANTHROPIC_API_KEY  — enables parsing (else { available: false })

import { corsFor, json } from "../_shared/cors.ts";
import { requireUserOrEdgeSecret } from "../_shared/auth.ts";
import { checkRateLimit } from "../_shared/rate-limit.ts";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY");
// Currently issued Anthropic model id. `claude-opus-4-8` was a placeholder
// that would 400 at runtime — pinned to the current opus point release.
const CLAUDE_MODEL = "claude-opus-4-5";

const LANG: Record<string, string> = {
  uz: "Uzbek (Latin script)",
  ru: "Russian",
  en: "English",
};

const emitProfileTool = {
  name: "emit_profile",
  description: "Return the structured profile parsed from the résumé.",
  input_schema: {
    type: "object",
    properties: {
      fullName: { type: "string", description: "The candidate's full name." },
      headline: {
        type: "string",
        description: "A short current role/title, e.g. 'Driver' or 'Barista'.",
      },
      bio: {
        type: "string",
        description: "A 2-3 sentence professional summary about the person.",
      },
      skills: {
        type: "array",
        items: { type: "string" },
        description: "Individual skills, each a short phrase.",
      },
      experiences: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            companyName: { type: "string" },
            startYear: { type: "integer" },
            endYear: {
              type: "integer",
              description: "Omit if the role is current/ongoing.",
            },
            isCurrent: { type: "boolean" },
            description: { type: "string" },
          },
          required: ["title"],
        },
      },
      educations: {
        type: "array",
        items: {
          type: "object",
          properties: {
            school: { type: "string" },
            degree: { type: "string" },
            field: { type: "string" },
            startYear: { type: "integer" },
            endYear: { type: "integer" },
          },
          required: ["school"],
        },
      },
    },
    required: ["skills", "experiences", "educations"],
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsFor(req) });
  }
  if (req.method !== "POST") {
    return json({ error: "method not allowed" }, 405, req);
  }

  // Require either a signed-in Supabase user JWT (Flutter ResumeAiRepository)
  // or server-to-server EDGE_SHARED_SECRET. Bare anon keys are rejected.
  const denied = await requireUserOrEdgeSecret(req);
  if (denied) return denied;

  const authTail = req.headers.get("authorization")?.slice(-24) ?? "";
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
  const rl = checkRateLimit(`parse:${authTail || ip}`, 10, 60);
  if (!rl.allowed) {
    return json(
      { ok: false, error: "rate_limited", retryAfter: rl.retryAfter },
      429,
      req,
    );
  }

  if (!ANTHROPIC_API_KEY) return json({ available: false }, 200, req);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch (_) {
    return json({ error: "invalid json" }, 400, req);
  }

  const fileBase64 = String(body.fileBase64 ?? "");
  const mimeType = String(body.mimeType ?? "");
  const lang = LANG[String(body.locale ?? "uz")] ?? LANG.uz;
  if (!fileBase64) return json({ error: "fileBase64 required" }, 400, req);
  if (fileBase64.length > 14_000_000) {
    return json({ available: false, reason: "file_too_large" }, 200, req);
  }

  // Claude reads PDFs as a `document` block and images as an `image` block.
  const isPdf = mimeType === "application/pdf";
  const isImage = mimeType.startsWith("image/");
  if (!isPdf && !isImage) {
    // DOC/DOCX etc. can't be read natively — tell the client to fall back.
    return json({ available: false, reason: "unsupported_type" }, 200, req);
  }

  const source = {
    type: "base64",
    media_type: isPdf ? "application/pdf" : mimeType,
    data: fileBase64,
  };
  const fileBlock = isPdf
    ? { type: "document", source }
    : { type: "image", source };

  const system =
    "You extract structured profile data from a job-seeker's résumé for " +
    "Yollla, a blue-collar job marketplace in Uzbekistan. Return ONLY what the " +
    `résumé actually states — never invent facts. Write the headline and bio ` +
    `in ${lang}. Keep skills as short individual phrases. Use 4-digit years.`;

  try {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: 2048,
        system,
        tools: [emitProfileTool],
        tool_choice: { type: "tool", name: "emit_profile" },
        messages: [
          {
            role: "user",
            content: [
              fileBlock,
              { type: "text", text: "Parse this résumé into the profile." },
            ],
          },
        ],
      }),
    });

    if (!resp.ok) {
      console.error("anthropic parse-resume", resp.status, await resp.text());
      return json({ available: false, reason: "provider_error" }, 200, req);
    }
    const data = await resp.json();
    const block = Array.isArray(data?.content)
      ? data.content.find(
        (b: Record<string, unknown>) => b?.type === "tool_use",
      )
      : null;
    const profile = (block?.input ?? {}) as Record<string, unknown>;
    return json({ available: true, profile }, 200, req);
  } catch (e) {
    console.error("parse-resume failed", e);
    return json({ available: false, reason: "provider_error" }, 200, req);
  }
});
