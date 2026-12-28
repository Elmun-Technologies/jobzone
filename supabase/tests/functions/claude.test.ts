import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import {
  callClaudeJson,
  CLAUDE_MODEL,
  CLAUDE_MODELS,
  claudeJsonBody,
  ClaudeReplyError,
  FALLBACK_BETA,
  isClaudeModel,
  readClaudeJson,
} from "../../functions/_shared/claude.ts";

type Handler = (req: Request) => Promise<Response>;
type Sent = { url: string; headers: Record<string, string>; body: Record<string, unknown> };

/** A Messages API response carrying [obj] as the reply text, after thinking. */
function reply(obj: unknown, extra: Record<string, unknown> = {}) {
  return {
    type: "message",
    stop_reason: "end_turn",
    content: [
      { type: "thinking", thinking: "", signature: "sig" },
      { type: "text", text: JSON.stringify(obj) },
    ],
    ...extra,
  };
}

/** Every object node in a JSON schema closes its properties (structured outputs require it). */
function assertStrict(schema: unknown, path = "$") {
  if (!schema || typeof schema !== "object") return;
  const s = schema as Record<string, unknown>;
  if (s.type === "object") {
    assert.equal(s.additionalProperties, false, `${path}: additionalProperties must be false`);
  }
  for (const k of ["minimum", "maximum", "minLength", "maxLength", "multipleOf"]) {
    assert.ok(!(k in s), `${path}: ${k} is not supported by structured outputs`);
  }
  for (const [k, v] of Object.entries(s)) {
    if (k === "properties" && v && typeof v === "object") {
      for (const [p, sub] of Object.entries(v)) assertStrict(sub, `${path}.${p}`);
    } else if (k === "items") {
      assertStrict(v, `${path}[]`);
    }
  }
}

describe("the chosen model", () => {
  const opts = {
    system: "s",
    content: "c",
    schema: { type: "object", properties: {}, additionalProperties: false },
    effort: "low" as const,
  };

  it("offers Opus, Sonnet and Haiku, Opus by default", () => {
    assert.deepEqual([...CLAUDE_MODELS], [
      "claude-opus-5-6", "claude-sonnet-5-6", "claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5",
    ]);
    assert.ok(isClaudeModel("claude-sonnet-5-5"));
    assert.ok(!isClaudeModel("claude-opus-5"), "a prefix of a known id is not a model");
    assert.ok(!isClaudeModel(null));
  });

  it("Opus and Sonnet keep the server-side fallbacks", () => {
    for (const model of CLAUDE_MODELS.filter((m) => !m.includes("haiku"))) {
      const b = claudeJsonBody({ ...opts, model });
      assert.equal(b.model, model);
      assert.equal(b.fallbacks, "default");
    }
  });

  it("caches the instructions only when asked to", () => {
    assert.equal(claudeJsonBody(opts).system, "s");
    assert.deepEqual(claudeJsonBody({ ...opts, cacheSystem: true }).system, [
      { type: "text", text: "s", cache_control: { type: "ephemeral" } },
    ]);
  });

  it("a reply that broke the schema is an error, not half an answer", () => {
    assert.throws(
      () => readClaudeJson({ stop_reason: "schema_enforcement_failed", content: [{ type: "text", text: "{}" }] }),
      /schema_enforcement_failed/,
    );
  });

  it("Haiku sends no fallbacks and no fallback beta header (it has none)", async () => {
    const b = claudeJsonBody({ ...opts, model: "claude-haiku-5-5" });
    assert.equal(b.model, "claude-haiku-5-5");
    assert.ok(!("fallbacks" in b));
    let headers: Record<string, string> = {};
    const fetchFn = (async (_url: string, init: RequestInit) => {
      headers = init.headers as Record<string, string>;
      return new Response(JSON.stringify(reply({ ok: true })), { status: 200 });
    }) as unknown as typeof fetch;
    await callClaudeJson("k", { ...opts, model: "claude-haiku-5-5" }, { fetchFn });
    assert.ok(!("anthropic-beta" in headers));
  });
});

describe("claude request body", () => {
  const body = claudeJsonBody({
    system: "sys",
    content: "hi",
    schema: { type: "object", properties: {}, additionalProperties: false },
    effort: "low",
  });

  it("uses the current model, structured output, effort and default fallbacks", () => {
    assert.equal(body.model, CLAUDE_MODEL);
    assert.equal(CLAUDE_MODEL, "claude-opus-5-6");
    assert.deepEqual(body.output_config, {
      effort: "low",
      format: {
        type: "json_schema",
        schema: { type: "object", properties: {}, additionalProperties: false },
      },
    });
    assert.equal(body.fallbacks, "default");
    assert.equal(body.max_tokens, 16000, "room for the thinking as well as the reply");
  });

  it("sends nothing the model rejects", () => {
    for (const k of ["tool_choice", "tools", "temperature", "top_p", "top_k", "thinking"]) {
      assert.ok(!(k in body), `${k} must not be sent`);
    }
    const msgs = body.messages as { role: string }[];
    assert.equal(msgs.length, 1);
    assert.equal(msgs[0].role, "user", "no assistant prefill");
  });
});

describe("claude reply", () => {
  it("reads the JSON text and skips thinking", () => {
    assert.deepEqual(readClaudeJson(reply({ a: 1 })), { a: 1 });
  });

  it("joins a reply split over several text blocks", () => {
    const data = {
      stop_reason: "end_turn",
      content: [{ type: "text", text: '{"a":' }, { type: "text", text: "2}" }],
    };
    assert.deepEqual(readClaudeJson(data), { a: 2 });
  });

  it("reads the fallback model's answer, not text before the fallback block", () => {
    const data = {
      stop_reason: "end_turn",
      content: [
        { type: "text", text: "partial" },
        { type: "fallback", model: "claude-opus-5" },
        { type: "text", text: '{"ok":true}' },
      ],
    };
    assert.deepEqual(readClaudeJson(data), { ok: true });
  });

  it("throws on a refusal, a cut-off reply, or a reply that is not a JSON object", () => {
    const cases: [unknown, string][] = [
      [{ stop_reason: "refusal", content: [] }, "refusal"],
      [{ stop_reason: "max_tokens", content: [{ type: "text", text: '{"a":' }] }, "max_tokens"],
      [{ stop_reason: "end_turn", content: [{ type: "text", text: "no" }] }, "no_json"],
      [{ stop_reason: "end_turn", content: [{ type: "text", text: "[1]" }] }, "no_json"],
      [{ stop_reason: "end_turn", content: [] }, "no_json"],
      [null, "no_json"],
    ];
    for (const [data, reason] of cases) {
      assert.throws(
        () => readClaudeJson(data),
        (e: unknown) => e instanceof ClaudeReplyError && e.reason === reason,
      );
    }
  });
});

describe("claude call", () => {
  it("sends the key, the API version and the fallback beta", async () => {
    let sent: Sent | null = null;
    const fetchFn = (async (url: string, init: RequestInit) => {
      sent = {
        url,
        headers: init.headers as Record<string, string>,
        body: JSON.parse(String(init.body)),
      };
      return new Response(JSON.stringify(reply({ x: "y" })), { status: 200 });
    }) as unknown as typeof fetch;
    const out = await callClaudeJson("k-123", {
      system: "s",
      content: "c",
      schema: { type: "object", properties: {}, additionalProperties: false },
      effort: "low",
    }, { fetchFn });
    assert.deepEqual(out, { x: "y" });
    assert.ok(sent);
    const s = sent as Sent;
    assert.equal(s.url, "https://api.anthropic.com/v1/messages");
    assert.equal(s.headers["x-api-key"], "k-123");
    assert.equal(s.headers["anthropic-version"], "2023-06-01");
    assert.equal(s.headers["anthropic-beta"], FALLBACK_BETA);
  });

  it("throws on an HTTP error", async () => {
    const fetchFn = (async () =>
      new Response("bad", { status: 400 })) as unknown as typeof fetch;
    await assert.rejects(
      callClaudeJson("k", {
        system: "s",
        content: "c",
        schema: { type: "object", properties: {}, additionalProperties: false },
        effort: "low",
      }, { fetchFn }),
      /anthropic 400/,
    );
  });
});

// The two functions end to end: Deno.serve is captured, fetch is faked, and
// the edge secret stands in for a signed-in user.
describe("AI edge functions on the current model", () => {
  const handlers: Handler[] = [];
  const realFetch = globalThis.fetch;
  let sent: Sent[] = [];
  let nextReply: unknown = null;
  let draft: Handler;
  let resume: Handler;

  before(async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    process.env.EDGE_SHARED_SECRET = "edge-secret";
    const D = globalThis.Deno as unknown as Record<string, unknown>;
    D.serve = (h: Handler) => {
      handlers.push(h);
    };
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      sent.push({
        url: String(url),
        headers: init.headers as Record<string, string>,
        body: JSON.parse(String(init.body)),
      });
      if (nextReply instanceof Response) return nextReply;
      return new Response(JSON.stringify(nextReply), { status: 200 });
    }) as unknown as typeof fetch;
    await import("../../functions/generate-job-content/index.ts");
    await import("../../functions/parse-resume/index.ts");
    [draft, resume] = handlers;
  });

  after(() => {
    globalThis.fetch = realFetch;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.EDGE_SHARED_SECRET;
  });

  const call = (h: Handler, body: unknown, ip: string) =>
    h(
      new Request("https://fn.local/", {
        method: "POST",
        headers: {
          "x-edge-secret": "edge-secret",
          "x-forwarded-for": ip,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );

  it("draft: structured output from Claude", async () => {
    sent = [];
    nextReply = reply({
      description: "D",
      responsibilities: "R",
      requirements: "Q",
      benefits: "B",
    });
    const res = await call(draft, { title: "Omborchi", locale: "uz" }, "10.0.0.1");
    const out = await res.json();
    assert.equal(out.source, "claude");
    assert.equal(out.description, "D");
    assert.equal(out.benefits, "B");
    assert.equal(sent.length, 1);
    const b = sent[0].body;
    assert.equal(b.model, "claude-opus-5-6");
    assert.ok(!("tool_choice" in b) && !("tools" in b));
    const oc = b.output_config as { effort: string; format: { schema: unknown } };
    assert.equal(oc.effort, "low");
    assertStrict(oc.format.schema);
  });

  it("draft: a refusal falls back to the template", async () => {
    nextReply = { stop_reason: "refusal", content: [] };
    const res = await call(draft, { title: "Omborchi", locale: "uz" }, "10.0.0.2");
    const out = await res.json();
    assert.equal(out.ok, true);
    assert.equal(out.source, "template");
    assert.ok(String(out.description).length > 0);
  });

  it("match: structured output, score clamped to 0-100", async () => {
    sent = [];
    nextReply = reply({ score: 140, summary: "S", strengths: ["a"], gaps: [] });
    const res = await call(draft, {
      action: "match",
      title: "Haydovchi",
      jobSkills: ["B toifa"],
      mySkills: ["B toifa"],
      locale: "uz",
    }, "10.0.0.3");
    const out = await res.json();
    assert.equal(out.source, "claude");
    assert.equal(out.score, 100);
    assertStrict((sent[0].body.output_config as { format: { schema: unknown } }).format.schema);
  });

  it("match: an HTTP error falls back to the rule-based score", async () => {
    nextReply = new Response("overloaded", { status: 529 });
    const res = await call(draft, {
      action: "match",
      jobSkills: ["B toifa", "C toifa"],
      mySkills: ["B toifa"],
    }, "10.0.0.4");
    const out = await res.json();
    assert.equal(out.source, "rule");
    assert.equal(out.score, 50);
  });

  it("parse-resume: no external transfer without per-file consent or a verified type", async () => {
    sent = [];
    const file = { fileBase64: "JVBERi0xLjQK", mimeType: "application/pdf" };
    for (const aiConsent of [false, undefined, "true", 1]) {
      const res = await call(resume, { ...file, aiConsent }, "10.0.0.8");
      assert.equal(res.status, 403);
      assert.equal(res.headers.get("cache-control"), "private, no-store");
    }
    const mismatch = await call(resume, { ...file, aiConsent: true, mimeType: "image/png" }, "10.0.0.8");
    assert.equal((await mismatch.json()).reason, "unsupported_type");
    assert.equal(sent.length, 0);
  });

  it("parse-resume: restricts the response to fields shown for review", async () => {
    nextReply = reply({
      bio: "Driver +998 90 123 45 67",
      address: "Tashkent",
      skills: ["Driving", "private@example.com", 5],
      experiences: [{ title: "Driver", phone: "998901234567" }],
    });
    const res = await call(resume, {
      aiConsent: true, fileBase64: "JVBERi0xLjQK", mimeType: "application/pdf",
    }, "10.0.0.9");
    assert.deepEqual((await res.json()).profile, {
      bio: "Driver", skills: ["Driving"], experiences: [{ title: "Driver", isCurrent: false }], educations: [],
    });
    assert.equal(res.headers.get("cache-control"), "private, no-store");
  });

  it("parse-resume: reads the document with a strict schema at medium effort", async () => {
    sent = [];
    const profile = { skills: ["Payvandlash"], experiences: [], educations: [] };
    nextReply = reply(profile);
    const res = await call(resume, {
      aiConsent: true,
      fileBase64: "JVBERi0xLjQK",
      mimeType: "application/pdf",
      locale: "uz",
    }, "10.0.0.5");
    const out = await res.json();
    assert.deepEqual(out, { available: true, profile });
    const b = sent[0].body;
    assert.equal(b.model, "claude-opus-5-6");
    const oc = b.output_config as { effort: string; format: { schema: unknown } };
    assert.equal(oc.effort, "medium");
    assertStrict(oc.format.schema);
    const content = (b.messages as { content: { type: string }[] }[])[0].content;
    assert.equal(content[0].type, "document");
  });

  it("parse-resume: a refusal tells the client to fall back to manual entry", async () => {
    nextReply = { stop_reason: "refusal", content: [] };
    const res = await call(resume, {
      aiConsent: true,
      fileBase64: "JVBERi0xLjQK",
      mimeType: "application/pdf",
    }, "10.0.0.6");
    assert.deepEqual(await res.json(), { available: false, reason: "provider_error" });
  });
});
