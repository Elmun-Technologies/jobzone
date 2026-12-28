import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  type ClaimedChannelPost,
  deliverChannelPosts,
  type DeliveryStore,
  type SentMessage,
  isSilent,
  POST_SPACING_MS,
  sendProblem,
} from "../../functions/_shared/channel-delivery.ts";
import type { TgReply } from "../../functions/_shared/telegram-bot.ts";

const NOON = Date.UTC(2026, 11, 28, 7, 0); // 12:00 in Tashkent

const claimed = (chat: string, id: string, over: Partial<ClaimedChannelPost> = {}): ClaimedChannelPost => ({
  chat_id: chat,
  lang: "uz",
  is_main: false,
  fresh: true,
  attempts: 1,
  chat_error: null,
  job: {
    id, title: `Ish ${id}`, region: "Samarqand", salary_min: 3_000_000, salary_max: null, currency: "UZS",
  },
  ...over,
});

/** A fake Telegram, store and clock; [answer] decides each call. */
function stand(answer: (method: string, body: Record<string, unknown>, n: number) => TgReply<SentMessage>) {
  const log: string[] = [];
  const calls: { method: string; body: Record<string, unknown>; at: number }[] = [];
  let t = NOON;
  const store: DeliveryStore = {
    sent: async (c, j, m, ph) => void log.push(`sent ${c} ${j} ${m}${ph ? ` ${ph}` : ""}`),
    failed: async (c, j, e) => void log.push(`failed ${c} ${j} ${e}`),
    release: async (c, j, a) => void log.push(`release ${c} ${j} ${a}`),
    pause: async (c, s, e) => void log.push(`pause ${c} ${s} ${e}`),
    healthy: async (c) => void log.push(`healthy ${c}`),
  };
  return {
    log,
    calls,
    run: (posts: ClaimedChannelPost[]) =>
      deliverChannelPosts(
        posts,
        async (method, body) => {
          calls.push({ method, body, at: t });
          return answer(method, body, calls.length);
        },
        store,
        { webappUrl: "https://yolla.example", now: () => t, sleep: async (ms) => void (t += ms) },
      ),
  };
}

const ok = (id = 7): TgReply<SentMessage> => ({ ok: true, result: { message_id: id } });

describe("channel delivery", () => {
  it("posts each vacancy, spaced, and writes down the message", async () => {
    const s = stand((_m, _b, n) => ok(n));
    const out = await s.run([claimed("@a", "1"), claimed("@a", "2")]);
    assert.deepEqual(out, { "@a": { sent: 2 } });
    assert.deepEqual(s.log, ["sent @a 1 1", "sent @a 2 2"]);
    assert.equal(s.calls[1].at - s.calls[0].at, POST_SPACING_MS);
    assert.match(String(s.calls[0].body.caption), /Ish 1/);
    assert.equal(s.calls[0].body.disable_notification, false);
  });

  it("a rate limit puts the rest back untouched and waits as long as asked", async () => {
    const s = stand((_m, _b, n) => n === 1 ? ok() : { ok: false, error_code: 429, parameters: { retry_after: 40 } });
    await s.run([claimed("@a", "1"), claimed("@a", "2", { attempts: 2 }), claimed("@a", "3")]);
    assert.deepEqual(s.log, ["sent @a 1 7", "release @a 2 1", "release @a 3 0", "pause @a 41 null"]);
  });

  it("a channel that refuses the bot is paused with the reason; no vacancy is used up", async () => {
    const s = stand((_m, b) =>
      b.chat_id === "@bad" ? { ok: false, error_code: 403, description: "Forbidden: bot was kicked" } : ok()
    );
    const out = await s.run([claimed("@bad", "1"), claimed("@good", "1")]);
    assert.equal(out["@good"].sent, 1);
    assert.equal(out["@bad"].sent, 0);
    assert.ok(s.log.includes("release @bad 1 0"));
    assert.ok(s.log.includes("pause @bad 600 Forbidden: bot was kicked"));
  });

  it("one post Telegram cannot take does not hold up the others", async () => {
    const s = stand((_m, _b, n) => n <= 2 ? { ok: false, error_code: 400, description: "Bad Request: can't parse" } : ok());
    await s.run([claimed("@a", "1"), claimed("@a", "2")]);
    assert.deepEqual(s.log, ["failed @a 1 Bad Request: can't parse", "sent @a 2 7"]);
  });

  it("sends the vacancy's card in every channel, the main one too, with the buttons", async () => {
    const s = stand(() => ({ ok: true, result: { message_id: 7, photo: [{ file_id: "small" }, { file_id: "big" }] } }));
    await s.run([claimed("@main", "1", { is_main: true })]);
    assert.equal(s.calls[0].method, "sendPhoto");
    assert.equal(s.calls[0].body.photo, "https://yolla.example/uz/jobs/1/share/og");
    const { inline_keyboard } = s.calls[0].body.reply_markup as { inline_keyboard: { url: string }[][] };
    assert.equal(inline_keyboard.length, 3);
    assert.deepEqual(s.log, ["sent @main 1 7 big"]);
  });

  it("a card another channel already got is not drawn again", async () => {
    const s = stand(() => ok());
    const p = claimed("@a", "1");
    p.job.photo_id = "big";
    await s.run([p]);
    assert.equal(s.calls[0].body.photo, "big");
  });

  it("a card Telegram cannot load falls back to a text with the preview", async () => {
    const s = stand((m) => m === "sendPhoto" ? { ok: false, error_code: 400, description: "failed to get HTTP URL content" } : ok());
    await s.run([claimed("@a", "1")]);
    assert.deepEqual(s.calls.map((c) => c.method), ["sendPhoto", "sendMessage"]);
    assert.match(JSON.stringify(s.calls[1].body.link_preview_options), /share\/og/);
    assert.deepEqual(s.log, ["sent @a 1 7"]);
  });

  it("stops in time and returns what it did not reach", async () => {
    const s = stand(() => ok());
    await s.run(Array.from({ length: 18 }, (_, i) => claimed("@a", String(i))));
    const sent = s.log.filter((l) => l.startsWith("sent")).length;
    const released = s.log.filter((l) => l.startsWith("release")).length;
    assert.equal(sent + released, 18);
    assert.ok(released > 0, "eighteen spaced posts do not fit in one run");
    assert.ok(s.calls.at(-1)!.at - NOON <= 46_000);
  });

  it("clears the channel's error once it takes a post again", async () => {
    const s = stand(() => ok());
    await s.run([claimed("@a", "1", { chat_error: "x" }), claimed("@a", "2", { chat_error: "x" })]);
    assert.deepEqual(s.log, ["sent @a 1 7", "healthy @a", "sent @a 2 7"]);
  });
});

describe("what a refusal means", () => {
  it("tells the pace, the channel and the post apart", () => {
    assert.deepEqual(sendProblem({ ok: false, error_code: 429 }), { kind: "wait", seconds: 30 });
    for (const r of [
      { ok: false, error_code: 401 },
      { ok: false, error_code: 400, description: "Bad Request: chat not found" },
      { ok: false, error_code: 400, description: "Bad Request: need administrator rights in the channel chat" },
      { ok: false, error_code: 502 },
      { ok: false, description: "network down" },
    ]) assert.equal(sendProblem(r).kind, "channel", JSON.stringify(r));
    assert.equal(sendProblem({ ok: false, error_code: 400, description: "BUTTON_URL_INVALID" }).kind, "post");
  });

  it("backlog, the main channel and the night make no sound", () => {
    assert.equal(isSilent({ is_main: false, fresh: true }, NOON), false);
    assert.equal(isSilent({ is_main: true, fresh: true }, NOON), true);
    assert.equal(isSilent({ is_main: false, fresh: false }, NOON), true);
    assert.equal(isSilent({ is_main: false, fresh: true }, Date.UTC(2026, 11, 28, 18, 0)), true);
  });
});
