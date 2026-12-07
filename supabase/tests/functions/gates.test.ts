import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  requireEdgeSecret,
  requireTelegramSecret,
  requireUserOrEdgeSecret,
  timingSafeEqual,
} from "../../functions/_shared/auth.ts";
import { checkRateLimit } from "../../functions/_shared/rate-limit.ts";

const req = (headers: Record<string, string> = {}) =>
  new Request("https://fn.local/x", { method: "POST", headers });

afterEach(() => {
  delete process.env.EDGE_SHARED_SECRET;
  delete process.env.TELEGRAM_WEBHOOK_SECRET;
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
  it("fails closed, then checks Telegram's secret token header", () => {
    assert.equal(requireTelegramSecret(req())?.status, 503);
    process.env.TELEGRAM_WEBHOOK_SECRET = "tg-secret";
    assert.equal(requireTelegramSecret(req())?.status, 401);
    assert.equal(
      requireTelegramSecret(req({ "x-telegram-bot-api-secret-token": "tg-secreT" }))?.status,
      401,
    );
    assert.equal(
      requireTelegramSecret(req({ "x-telegram-bot-api-secret-token": "tg-secret" })),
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
