import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { describe, it } from "node:test";

import { clickSign, clickSignValid } from "../../functions/click-merchant/sign.ts";
import { md5Hex } from "../../functions/_shared/md5.ts";
import {
  standardWebhookSignature,
  verifyStandardWebhook,
} from "../../functions/_shared/standard-webhooks.ts";

describe("md5Hex", () => {
  it("matches the RFC 1321 test suite", () => {
    assert.equal(md5Hex(""), "d41d8cd98f00b204e9800998ecf8427e");
    assert.equal(md5Hex("abc"), "900150983cd24fb0d6963f7d28e17f72");
    assert.equal(
      md5Hex("12345678901234567890123456789012345678901234567890123456789012345678901234567890"),
      "57edf4a22be3c955ac49da2e2107b67a",
    );
  });

  it("matches node:crypto on every padding boundary and on UTF-8", () => {
    for (let n = 0; n < 200; n++) {
      const s = randomBytes(n).toString("base64").slice(0, n) + (n % 7 === 0 ? "сўм ʻ" : "");
      assert.equal(md5Hex(s), createHash("md5").update(s, "utf8").digest("hex"), `length ${n}`);
    }
  });
});

describe("Click callback signature", () => {
  const base = {
    clickTransId: "2318",
    serviceId: "1234",
    secret: "S3CRET",
    merchantTransId: "5f8c0b3e-1111-4222-8333-444455556666",
    merchantPrepareId: "77",
    amount: "50000.00",
    signTime: "2026-12-07 10:00:00",
  };
  const md5 = (s: string) => createHash("md5").update(s).digest("hex");

  it("Prepare signs without merchant_prepare_id", () => {
    const i = { ...base, action: "0" };
    assert.equal(
      clickSign(i),
      md5("2318" + "1234" + "S3CRET" + base.merchantTransId + "50000.00" + "0" + base.signTime),
    );
  });

  it("Complete folds merchant_prepare_id in after merchant_trans_id", () => {
    const i = { ...base, action: "1" };
    assert.equal(
      clickSign(i),
      md5("2318" + "1234" + "S3CRET" + base.merchantTransId + "77" + "50000.00" + "1" + base.signTime),
    );
  });

  it("accepts the right signature (any case) and rejects a tampered amount", () => {
    const i = { ...base, action: "1" };
    const good = clickSign(i);
    assert.ok(clickSignValid(i, good));
    assert.ok(clickSignValid(i, good.toUpperCase()));
    assert.ok(!clickSignValid({ ...i, amount: "1.00" }, good));
    assert.ok(!clickSignValid({ ...i, secret: "guess" }, good));
    assert.ok(!clickSignValid(i, ""));
  });
});

describe("Standard Webhooks (send-sms-hook)", () => {
  const key = randomBytes(24);
  const secret = `v1,whsec_${key.toString("base64")}`;
  const now = 1_800_000_000;
  const body = JSON.stringify({ user: { phone: "+998901234567" }, sms: { otp: "123456" } });

  // An independent signer, straight from the spec, to check ours against.
  const sign = (id: string, ts: string, payload: string) =>
    createHmac("sha256", key).update(`${id}.${ts}.${payload}`).digest("base64");
  const headers = (id: string, ts: string, sig: string) =>
    new Headers({ "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": sig });

  it("produces the spec's signature", async () => {
    assert.equal(
      await standardWebhookSignature(secret, "msg_1", String(now), body),
      sign("msg_1", String(now), body),
    );
  });

  it("accepts a genuine call, also among several signatures", async () => {
    const ts = String(now);
    const sig = sign("msg_1", ts, body);
    assert.ok(await verifyStandardWebhook(headers("msg_1", ts, `v1,${sig}`), body, secret, now));
    assert.ok(
      await verifyStandardWebhook(
        headers("msg_1", ts, `v1,AAAA v1,${sig}`),
        body,
        secret,
        now,
      ),
    );
  });

  it("rejects a forged, altered, replayed or incomplete call", async () => {
    const ts = String(now);
    const sig = `v1,${sign("msg_1", ts, body)}`;
    const ok = (h: Headers, b = body, s: string | null = secret, t = now) =>
      verifyStandardWebhook(h, b, s, t);

    // another body (a different phone or code)
    assert.equal(await ok(headers("msg_1", ts, sig), body.replace("123456", "000000")), false);
    // another message id
    assert.equal(await ok(headers("msg_2", ts, sig)), false);
    // signed with someone else's key
    const other = createHmac("sha256", randomBytes(24)).update(`msg_1.${ts}.${body}`).digest("base64");
    assert.equal(await ok(headers("msg_1", ts, `v1,${other}`)), false);
    // replayed six minutes later, or dated in the future
    assert.equal(await ok(headers("msg_1", ts, sig), body, secret, now + 360), false);
    assert.equal(await ok(headers("msg_1", ts, sig), body, secret, now - 360), false);
    // a junk timestamp
    assert.equal(await ok(headers("msg_1", `${ts}abc`, sig)), false);
    // an unknown signature version
    assert.equal(await ok(headers("msg_1", ts, sig.replace("v1,", "v2,"))), false);
    // fail closed: no secret configured, or a header missing
    assert.equal(await ok(headers("msg_1", ts, sig), body, null), false);
    assert.equal(await ok(headers("msg_1", ts, sig), body, ""), false);
    assert.equal(
      await ok(new Headers({ "webhook-id": "msg_1", "webhook-timestamp": ts })),
      false,
    );
  });
});
