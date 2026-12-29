import assert from "node:assert/strict";
import { test } from "node:test";

import { removeClosedPosts } from "../../functions/_shared/channel-clean.ts";

test("one call per chat; a refused chat keeps its posts", async () => {
  const calls: unknown[] = [];
  const gone: unknown[] = [];
  const res = await removeClosedPosts(
    [
      { chat_id: "-1", message_ids: [4, 5] },
      { chat_id: "-2", message_ids: [7] },
      { chat_id: "-3", message_ids: [] },
      { chat_id: "-4", message_ids: [9] },
    ],
    async (method, body) => {
      calls.push([method, body]);
      return body.chat_id === "-2"
        ? { ok: false, error_code: 400, description: "Bad Request: message can't be deleted" }
        : { ok: true };
    },
    async (chat, ids) => void gone.push([chat, ids]),
  );
  assert.deepEqual(calls[0], ["deleteMessages", { chat_id: "-1", message_ids: [4, 5] }]);
  assert.equal(calls.length, 3);
  assert.deepEqual(gone, [["-1", [4, 5]], ["-4", [9]]]);
  assert.equal(res.removed, 3);
  assert.match(res.errors["-2"], /can't be deleted/);
});

test("a rate limit ends the run", async () => {
  let calls = 0;
  await removeClosedPosts(
    [{ chat_id: "-1", message_ids: [1] }, { chat_id: "-2", message_ids: [2] }],
    async () => (calls++, { ok: false, error_code: 429 }),
    async () => assert.fail("nothing was removed"),
  );
  assert.equal(calls, 1);
});
