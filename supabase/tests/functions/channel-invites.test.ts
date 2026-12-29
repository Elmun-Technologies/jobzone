import assert from "node:assert/strict";
import { test } from "node:test";

import { chatsWithoutLink, createMissingInvites } from "../../functions/_shared/channel-invites.ts";

const row = (chat_id: string, username: string | null = null, invite_url: string | null = null) =>
  ({ chat_id, username, invite_url });

test("only private channels without a link are asked for, each chat once", () => {
  assert.deepEqual(
    chatsWithoutLink([
      row("-1001"),
      row("-1001"),
      row("-1002", "yolla_ish"),
      row("-1003", null, "https://t.me/+abcdefgh12"),
      row("-1004"),
      row("-1004", null, "https://t.me/+abcdefgh34"),
      row("@yolla_andijon"),
    ]),
    ["-1001"],
  );
});

test("a refused channel is skipped, the others get their link", async () => {
  const saved: string[][] = [];
  const res = await createMissingInvites(
    [row("-1"), row("-2")],
    async (method, body) => {
      assert.equal(method, "createChatInviteLink");
      return body.chat_id === "-1"
        ? { ok: false, error_code: 400, description: "Bad Request: not enough rights" }
        : { ok: true, result: { invite_link: "https://t.me/+zzzzzzzz" } };
    },
    async (chat, url) => void saved.push([chat, url]),
  );
  assert.deepEqual(saved, [["-2", "https://t.me/+zzzzzzzz"]]);
  assert.equal(res.created, 1);
  assert.match(res.errors["-1"], /not enough rights/);
});

test("a rate limit ends the run", async () => {
  let calls = 0;
  await createMissingInvites(
    [row("-1"), row("-2")],
    async () => (calls++, { ok: false, error_code: 429, description: "Too Many Requests" }),
    async () => assert.fail("nothing to save"),
  );
  assert.equal(calls, 1);
});
