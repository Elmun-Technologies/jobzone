import assert from "node:assert/strict";
import test from "node:test";
import { deleteAccount } from "../../functions/delete-account/cleanup.ts";

const uid = "20000000-0000-4000-a000-000000000001";
const conversation = "30000000-0000-4000-a000-000000000002";
const personal = { bucket_id: "avatars", name: uid + "/me.png" };

test("purges nested files beyond page 2 and verifies an empty inventory before Auth", async () => {
  const rows = Array.from({ length: 245 }, (_, i) => ({
    bucket_id: "resumes",
    name: uid + "/nested/subfolder/cv " + i + ".pdf",
  }));
  rows.push(personal, {
    bucket_id: "chat-attachments",
    name: conversation + "/chat/file",
  });
  let checks = 0;
  let deleted = false;
  const result = await deleteAccount(uid, {
    async list() {
      checks++;
      return rows.slice(0, 100);
    },
    async remove(bucket, names) {
      for (const name of names) {
        const row = rows.shift();
        assert.deepEqual(row, { bucket_id: bucket, name });
      }
    },
    async deleteUser() {
      assert.equal(rows.length, 0);
      deleted = true;
    },
  });
  assert.equal(result, "ok");
  assert.equal(deleted, true);
  assert.equal(checks, 4);
});

test("fails closed on malformed inventories, other accounts and shared business media", async () => {
  for (
    const rows of [
      null,
      {},
      [null],
      [personal, { ...personal, name: conversation + "/x" }],
      [{ ...personal, name: uid + "/../x" }],
      [{ bucket_id: "company-media", name: uid + "/logo" }],
      [{ bucket_id: "chat-attachments", name: "invalid/path" }],
    ]
  ) {
    let changed = false;
    const result = await deleteAccount(uid, {
      async list() {
        return rows;
      },
      async remove() {
        changed = true;
      },
      async deleteUser() {
        changed = true;
      },
    });
    assert.equal(result, "cleanup_pending");
    assert.equal(changed, false);
  }
});

test("Storage or inventory outage and silent no-op never remove the Auth account", async () => {
  for (const failure of ["inventory", "remove", "no-progress"]) {
    let deleted = false;
    let lists = 0;
    const result = await deleteAccount(uid, {
      async list() {
        lists++;
        if (failure === "inventory") throw new Error("internal details");
        return [personal];
      },
      async remove() {
        if (failure === "remove") throw new Error("internal details");
      },
      async deleteUser() {
        deleted = true;
      },
    });
    assert.equal(result, "cleanup_pending");
    assert.equal(deleted, false);
    assert.ok(lists <= 2);
  }
});

test("partial Storage failure can be retried and Auth failure cannot become success", async () => {
  const rows = [personal, {
    bucket_id: "certificates",
    name: uid + "/file.pdf",
  }];
  let attempts = 0;
  let failure = true;
  const steps = {
    async list() {
      return rows.slice();
    },
    async remove(bucket: string) {
      if (failure && bucket === "certificates") throw new Error("private path");
      rows.shift();
    },
    async deleteUser() {
      attempts++;
      if (attempts === 1) throw new Error("private SQL error");
    },
  };
  assert.equal(await deleteAccount(uid, steps), "cleanup_pending");
  assert.equal(rows.length, 1);
  assert.equal(attempts, 0);
  failure = false;
  assert.equal(await deleteAccount(uid, steps), "delete_failed");
  assert.equal(rows.length, 0);
  assert.equal(await deleteAccount(uid, steps), "ok");
});
