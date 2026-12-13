import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  isAdminUser,
  requireAdmin,
  requireEdgeSecret,
  requireTelegramSecret,
  requireUserOrEdgeSecret,
  timingSafeEqual,
} from "../../functions/_shared/auth.ts";
import { telegramWebhookSecret } from "../../functions/_shared/telegram-bot.ts";
import { forgetIntegrationKeys } from "../../functions/_shared/integrations.ts";
import { checkRateLimit } from "../../functions/_shared/rate-limit.ts";

const req = (headers: Record<string, string> = {}) =>
  new Request("https://fn.local/x", { method: "POST", headers });

afterEach(() => {
  delete process.env.EDGE_SHARED_SECRET;
  delete process.env.TELEGRAM_WEBHOOK_SECRET;
  delete process.env.TELEGRAM_BOT_TOKEN;
  forgetIntegrationKeys();
});

describe("server-to-server secret gate", () => {
  it("fails closed when the secret is not configured", () => {
    assert.equal(requireEdgeSecret(req({ "x-edge-secret": "" }))?.status, 503);
    assert.equal(requireEdgeSecret(req({ "x-edge-secret": "anything" }))?.status, 503);
  });

  it("refuses a missing or wrong secret and lets the right one through", () => {
    process.env.EDGE_SHARED_SECRET = "edge-s3cret";
    assert.equal(requireEdgeSecret(req())?.status, 401);
    assert.equal(requireEdgeSecret(req({ "x-edge-secret": "edge-s3cre" }))?.status, 401);
    assert.equal(requireEdgeSecret(req({ "x-edge-secret": "edge-s3cret!" }))?.status, 401);
    assert.equal(requireEdgeSecret(req({ "x-edge-secret": "edge-s3cret" })), null);
  });

  it("a user-facing function without a token or secret says unauthorized", async () => {
    process.env.EDGE_SHARED_SECRET = "edge-s3cret";
    assert.equal((await requireUserOrEdgeSecret(req()))?.status, 401);
    assert.equal(
      (await requireUserOrEdgeSecret(req({ "x-edge-secret": "nope" })))?.status,
      401,
    );
    assert.equal(
      await requireUserOrEdgeSecret(req({ "x-edge-secret": "edge-s3cret" })),
      null,
    );
  });
});

describe("Telegram webhook gate", () => {
  it("derives the secret from the bot token when none is set", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123:abc";
    const derived = telegramWebhookSecret();
    assert.match(derived ?? "", /^[0-9a-f]{64}$/);
    assert.ok(!(derived ?? "").includes("123:abc"));
    assert.equal((await requireTelegramSecret(req()))?.status, 401);
    assert.equal(
      await requireTelegramSecret(req({ "x-telegram-bot-api-secret-token": derived! })),
      null,
    );
    // Another token gives another secret; an explicit secret wins.
    process.env.TELEGRAM_BOT_TOKEN = "123:abd";
    assert.notEqual(telegramWebhookSecret(), derived);
    process.env.TELEGRAM_WEBHOOK_SECRET = "tg-secret";
    assert.equal(telegramWebhookSecret(), "tg-secret");
  });


  it("fails closed, then checks Telegram's secret token header", async () => {
    assert.equal((await requireTelegramSecret(req()))?.status, 503);
    process.env.TELEGRAM_WEBHOOK_SECRET = "tg-secret";
    assert.equal((await requireTelegramSecret(req()))?.status, 401);
    assert.equal(
      (await requireTelegramSecret(req({ "x-telegram-bot-api-secret-token": "tg-secreT" })))
        ?.status,
      401,
    );
    assert.equal(
      await requireTelegramSecret(req({ "x-telegram-bot-api-secret-token": "tg-secret" })),
      null,
    );
  });
});

describe("timingSafeEqual", () => {
  it("is plain equality, including on prefixes and empty strings", () => {
    assert.ok(timingSafeEqual("", ""));
    assert.ok(timingSafeEqual("abc", "abc"));
    assert.ok(!timingSafeEqual("abc", "ab"));
    assert.ok(!timingSafeEqual("ab", "abc"));
    assert.ok(!timingSafeEqual("", "a"));
    assert.ok(!timingSafeEqual("abc", "abd"));
  });
});

describe("rate limit", () => {
  it("allows N per window, then asks to retry later", () => {
    const id = `test-${Math.random()}`;
    for (let i = 0; i < 3; i++) assert.ok(checkRateLimit(id, 3, 60).allowed);
    const blocked = checkRateLimit(id, 3, 60);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfter > 0 && blocked.retryAfter <= 60);
    assert.ok(checkRateLimit(`${id}-other`, 3, 60).allowed, "limits are per caller");
  });
});

describe("admin gate", () => {
  it("knows an admin by app_metadata.role, as is_admin() does", () => {
    assert.equal(isAdminUser({ app_metadata: { role: "admin" } }), true);
    assert.equal(isAdminUser({ app_metadata: { role: "employer" } }), false);
    assert.equal(isAdminUser({ app_metadata: {} }), false);
    assert.equal(isAdminUser(null), false);
  });

  it("refuses a request without a session token", async () => {
    assert.equal((await requireAdmin(req()))?.status, 401);
    assert.equal((await requireAdmin(req({ Authorization: "Bearer " })))?.status, 401);
  });
});
