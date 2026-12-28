// Integration keys (0111): the admin panel's value wins over the environment,
// and the checks behind the Integrations page read the services' answers right.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  CHECKABLE_KEYS,
  claudeModel,
  forgetIntegrationKeys,
  INTEGRATION_ENV,
  integrationKey,
  resolveIntegrationKey,
} from "../../functions/_shared/integrations.ts";
import { emailConfigured, sendEmail } from "../../functions/_shared/email.ts";
import {
  anthropicResult,
  checkAnthropicKey,
  checkTelegramToken,
  keyIsWrong,
  telegramResult,
} from "../../functions/_shared/integration-check.ts";
import { requireTelegramSecret } from "../../functions/_shared/auth.ts";
import {
  rememberBotUsername,
  telegramWebhookSecret,
} from "../../functions/_shared/telegram-bot.ts";

const realFetch = globalThis.fetch;

afterEach(() => {
  for (const k of [
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "ANTHROPIC_API_KEY",
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_WEBHOOK_SECRET",
    "TELEGRAM_GATEWAY_TOKEN",
    "RESEND_API_KEY",
  ]) delete process.env[k];
  globalThis.fetch = realFetch;
  forgetIntegrationKeys();
});

interface Call {
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A PostgREST stand-in answering integration_secret() from [saved]. */
function panel(saved: Record<string, string | null>, calls: Call[] = [], status = 200) {
  return (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url: String(url), headers: init.headers as Record<string, string>, body });
    return new Response(JSON.stringify(saved[body.p_name] ?? null), { status });
  }) as unknown as typeof fetch;
}

describe("where a key comes from", () => {
  it("the environment alone, when the panel cannot be asked", async () => {
    process.env.ANTHROPIC_API_KEY = " env-key ";
    assert.deepEqual(await resolveIntegrationKey("anthropic_api_key"), {
      value: "env-key",
      source: "env",
    });
    assert.equal(await integrationKey("telegram_bot_token"), null);
  });

  it("the panel's value wins, read as the service role", async () => {
    process.env.SUPABASE_URL = "http://kong:8000/";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    process.env.ANTHROPIC_API_KEY = "env-key";
    const calls: Call[] = [];
    const fetchFn = panel({ anthropic_api_key: "panel-key" }, calls);

    assert.deepEqual(await resolveIntegrationKey("anthropic_api_key", { fetchFn }), {
      value: "panel-key",
      source: "panel",
    });
    assert.equal(calls[0].url, "http://kong:8000/rest/v1/rpc/integration_secret");
    assert.equal(calls[0].headers.apikey, "service-key");
    assert.equal(calls[0].headers.Authorization, "Bearer service-key");
    assert.deepEqual(calls[0].body, { p_name: "anthropic_api_key" });

    // Nothing saved for the bot: its environment value, or none.
    assert.deepEqual(await resolveIntegrationKey("telegram_bot_token", { fetchFn }), {
      value: null,
      source: null,
    });
  });

  it("is remembered for a minute, then asked again", async () => {
    process.env.SUPABASE_URL = "http://kong:8000";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    const calls: Call[] = [];
    const saved: Record<string, string | null> = { telegram_bot_token: "1:first" };
    const fetchFn = panel(saved, calls);
    let t = 1_000_000;
    const now = () => t;

    assert.equal((await resolveIntegrationKey("telegram_bot_token", { fetchFn, now })).value, "1:first");
    saved.telegram_bot_token = "1:second";
    t += 59_000;
    assert.equal((await resolveIntegrationKey("telegram_bot_token", { fetchFn, now })).value, "1:first");
    assert.equal(calls.length, 1);
    t += 2_000;
    assert.equal((await resolveIntegrationKey("telegram_bot_token", { fetchFn, now })).value, "1:second");
    assert.equal(calls.length, 2);

    // forgetIntegrationKeys(): the page asks right after a save.
    saved.telegram_bot_token = "1:third";
    forgetIntegrationKeys();
    assert.equal((await resolveIntegrationKey("telegram_bot_token", { fetchFn, now })).value, "1:third");
  });

  it("a database that does not answer falls back to the environment, and is retried soon", async () => {
    process.env.SUPABASE_URL = "http://kong:8000";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    process.env.ANTHROPIC_API_KEY = "env-key";
    const calls: Call[] = [];
    let t = 0;
    const now = () => t;
    const down = panel({}, calls, 503);
    assert.deepEqual(await resolveIntegrationKey("anthropic_api_key", { fetchFn: down, now }), {
      value: "env-key",
      source: "env",
    });
    t += 11_000;
    const up = panel({ anthropic_api_key: "panel-key" }, calls);
    assert.equal((await resolveIntegrationKey("anthropic_api_key", { fetchFn: up, now })).value, "panel-key");

    forgetIntegrationKeys();
    const throws = (() => Promise.reject(new Error("connection refused"))) as unknown as typeof fetch;
    assert.equal((await resolveIntegrationKey("anthropic_api_key", { fetchFn: throws, now })).source, "env");
  });

  it("the Telegram webhook accepts the secret of the panel's token", async () => {
    process.env.SUPABASE_URL = "http://kong:8000";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    process.env.TELEGRAM_BOT_TOKEN = "111:old-token-from-env";
    globalThis.fetch = panel({ telegram_bot_token: "222:token-from-panel" });
    const req = (secret: string) =>
      new Request("https://fn.local/x", {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": secret },
      });
    const panelSecret = telegramWebhookSecret("222:token-from-panel")!;
    const envSecret = telegramWebhookSecret()!;
    assert.notEqual(panelSecret, envSecret);
    assert.equal(await requireTelegramSecret(req(panelSecret)), null);
    assert.equal((await requireTelegramSecret(req(envSecret)))?.status, 401);
  });
});

describe("the keys added in 0127 (Telegram Gateway, Resend)", () => {
  it("each falls back to its old environment variable", () => {
    assert.equal(INTEGRATION_ENV.telegram_gateway_token, "TELEGRAM_GATEWAY_TOKEN");
    assert.equal(INTEGRATION_ENV.resend_api_key, "RESEND_API_KEY");
    // Only the Claude key and the bot token have a live check.
    assert.deepEqual([...CHECKABLE_KEYS], ["anthropic_api_key", "telegram_bot_token"]);
  });

  it("the panel's Gateway token wins over the environment's", async () => {
    process.env.SUPABASE_URL = "http://kong:8000";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    process.env.TELEGRAM_GATEWAY_TOKEN = "env-gateway-token";
    const calls: Call[] = [];
    const fetchFn = panel({ telegram_gateway_token: "panel-gateway-token" }, calls);
    assert.deepEqual(await resolveIntegrationKey("telegram_gateway_token", { fetchFn }), {
      value: "panel-gateway-token",
      source: "panel",
    });
    assert.deepEqual(calls[0].body, { p_name: "telegram_gateway_token" });
  });

  it("email is on with a Resend key from the panel alone, and off with none", async () => {
    assert.equal(await emailConfigured(), false);
    const skipped = await sendEmail({
      to: "a@b.uz",
      content: { subject: "s", html: "<p>h</p>", text: "t" },
    });
    assert.deepEqual(skipped, { status: "skipped", error: "email not configured" });

    forgetIntegrationKeys();
    process.env.SUPABASE_URL = "http://kong:8000";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    const sent: { url: string; auth: string }[] = [];
    const rpc = panel({ resend_api_key: "re_from_panel_0000000000000000" });
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      if (String(url).includes("/rest/v1/rpc/")) return rpc(url, init);
      sent.push({ url: String(url), auth: (init.headers as Record<string, string>).Authorization });
      return new Response(JSON.stringify({ id: "msg_1" }), { status: 200 });
    }) as unknown as typeof fetch;
    assert.equal(await emailConfigured(), true);
    const result = await sendEmail({
      to: "a@b.uz",
      content: { subject: "s", html: "<p>h</p>", text: "t" },
    });
    assert.deepEqual(result, { status: "sent", id: "msg_1" });
    assert.equal(sent[0].url, "https://api.resend.com/emails");
    assert.equal(sent[0].auth, "Bearer re_from_panel_0000000000000000");
  });
});

describe("checking a key", () => {
  it("reads Anthropic's answers", () => {
    assert.deepEqual(anthropicResult(200, { content: [] }), { code: "ok" });
    assert.deepEqual(
      anthropicResult(401, { error: { type: "authentication_error", message: "invalid x-api-key" } }),
      { code: "invalid_key" },
    );
    assert.equal(
      anthropicResult(400, {
        error: {
          type: "invalid_request_error",
          message: "Your credit balance is too low to access the Anthropic API.",
        },
      }).code,
      "no_credit",
    );
    assert.equal(
      anthropicResult(404, { error: { type: "not_found_error", message: "model: x" } }).code,
      "no_access",
    );
    assert.equal(anthropicResult(403, { error: { message: "forbidden" } }).code, "no_access");
    assert.equal(anthropicResult(429, { error: { message: "rate limit" } }).code, "rate_limited");
    assert.equal(anthropicResult(529, null).code, "unreachable");
    assert.deepEqual(anthropicResult(400, { error: { message: "bad field" } }), {
      code: "error",
      detail: "bad field",
    });
    // Only a refused key stops a save; an account problem does not.
    assert.ok(keyIsWrong({ code: "invalid_key" }));
    assert.ok(!keyIsWrong({ code: "no_credit" }));
    assert.ok(!keyIsWrong({ code: "unreachable" }));
  });

  it("sends one small message on the functions' model, with the key in the header only", async () => {
    const calls: Call[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push({
        url: String(url),
        headers: init.headers as Record<string, string>,
        body: JSON.parse(String(init.body)),
      });
      return new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }] }), { status: 200 });
    }) as unknown as typeof fetch;
    assert.deepEqual(await checkAnthropicKey("sk-ant-test", fetchFn), { code: "ok" });
    assert.equal(calls[0].url, "https://api.anthropic.com/v1/messages");
    assert.equal(calls[0].headers["x-api-key"], "sk-ant-test");
    const body = calls[0].body as Record<string, unknown>;
    assert.equal(body.model, "claude-opus-5-6");
    assert.equal(body.max_tokens, 64);
    assert.ok(!JSON.stringify(body).includes("sk-ant-test"));

    const dead = (() => Promise.reject(new Error("timeout"))) as unknown as typeof fetch;
    assert.equal((await checkAnthropicKey("sk-ant-test", dead)).code, "unreachable");
  });

  it("reads Telegram's answers", async () => {
    assert.deepEqual(telegramResult({ ok: true, result: { username: "yolla_bot" } }), {
      code: "ok",
      detail: "@yolla_bot",
    });
    assert.deepEqual(telegramResult({ ok: false, error_code: 401, description: "Unauthorized" }), {
      code: "invalid_key",
    });
    assert.equal(telegramResult({ ok: false, error_code: 404, description: "Not Found" }).code, "invalid_key");
    assert.equal(telegramResult({ ok: false, error_code: 429 }).code, "rate_limited");
    assert.equal(telegramResult(null).code, "unreachable");

    const fetchFn = (async (url: string) => {
      assert.equal(String(url), "https://api.telegram.org/bot123:abc/getMe");
      return new Response(JSON.stringify({ ok: true, result: { username: "b" } }));
    }) as unknown as typeof fetch;
    assert.deepEqual(await checkTelegramToken("123:abc", fetchFn), { code: "ok", detail: "@b" });
  });
});

describe("the Claude model in use", () => {
  it("is the panel's choice, asked once a minute", async () => {
    process.env.SUPABASE_URL = "http://db.local";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    const urls: string[] = [];
    const fetchFn = (async (url: string) => {
      urls.push(String(url));
      return new Response(JSON.stringify("claude-haiku-5-5"), { status: 200 });
    }) as unknown as typeof fetch;
    let t = 1_000;
    const now = () => t;
    assert.equal(await claudeModel({ fetchFn, now }), "claude-haiku-5-5");
    assert.equal(await claudeModel({ fetchFn, now }), "claude-haiku-5-5");
    assert.deepEqual(urls, ["http://db.local/rest/v1/rpc/claude_model"]);
    t += 61_000;
    await claudeModel({ fetchFn, now });
    assert.equal(urls.length, 2, "a minute later the database is asked again");
  });

  it("asks for the import's model apart from the agents'", async () => {
    process.env.SUPABASE_URL = "http://db.local";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    const uses: string[] = [];
    const fetchFn = (async (_url: string, init: RequestInit) => {
      const use = JSON.parse(String(init.body)).p_use as string;
      uses.push(use);
      return new Response(JSON.stringify(use === "import" ? "claude-sonnet-5-6" : "claude-opus-5-6"));
    }) as unknown as typeof fetch;
    assert.equal(await claudeModel({ fetchFn }), "claude-opus-5-6");
    assert.equal(await claudeModel({ use: "import", fetchFn }), "claude-sonnet-5-6");
    assert.deepEqual(uses, ["agents", "import"]);
    forgetIntegrationKeys();
    const down = (async () => new Response("no", { status: 503 })) as unknown as typeof fetch;
    assert.equal(await claudeModel({ use: "import", fetchFn: down }), "claude-haiku-5-5");
  });

  it("is Opus when nothing known is set or the database cannot be asked", async () => {
    process.env.SUPABASE_URL = "http://db.local";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    const odd = (async () => new Response(JSON.stringify("gpt-5"), { status: 200 })) as unknown as typeof fetch;
    assert.equal(await claudeModel({ fetchFn: odd }), "claude-opus-5-6");
    forgetIntegrationKeys();
    const down = (async () => new Response("no", { status: 503 })) as unknown as typeof fetch;
    assert.equal(await claudeModel({ fetchFn: down }), "claude-opus-5-6");
  });

  it("the key check runs on the model it is asked about", async () => {
    let model = "";
    const fetchFn = (async (_url: string, init: RequestInit) => {
      model = JSON.parse(String(init.body)).model;
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    assert.equal((await checkAnthropicKey("sk-ant-x", fetchFn, "claude-sonnet-5-5")).code, "ok");
    assert.equal(model, "claude-sonnet-5-5");
    await checkAnthropicKey("sk-ant-x", fetchFn);
    assert.equal(model, "claude-opus-5-6");
  });
});

describe("the bot's username for the web's t.me link (0115)", () => {
  /** Telegram and PostgREST in one stand-in; records what reaches the database. */
  function stand(getMe: unknown, stored: unknown[]) {
    return (async (url: string, init: RequestInit) => {
      const u = String(url);
      if (u.includes("api.telegram.org")) {
        assert.ok(u.endsWith("/getMe"), u);
        return new Response(JSON.stringify(getMe));
      }
      assert.ok(u.endsWith("/rest/v1/rpc/set_telegram_bot_username"), u);
      stored.push(JSON.parse(String(init.body)));
      return new Response("null");
    }) as unknown as typeof fetch;
  }

  it("stores the name getMe reports", async () => {
    process.env.SUPABASE_URL = "http://db.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    const stored: unknown[] = [];
    await rememberBotUsername("123:abc", stand({ ok: true, result: { username: "yolla_bot" } }, stored));
    assert.deepEqual(stored, [{ p_username: "yolla_bot" }]);
  });

  it("removes it when there is no token", async () => {
    process.env.SUPABASE_URL = "http://db.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    const stored: unknown[] = [];
    await rememberBotUsername("", stand(null, stored));
    assert.deepEqual(stored, [{ p_username: null }]);
  });

  it("keeps what is stored when Telegram refuses the token", async () => {
    process.env.SUPABASE_URL = "http://db.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    const stored: unknown[] = [];
    await rememberBotUsername("bad", stand({ ok: false, error_code: 401 }, stored));
    assert.deepEqual(stored, []);
  });
});
