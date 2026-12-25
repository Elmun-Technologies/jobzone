import { deliver } from "./delivery.ts";
const conf = {
  telegram: "fake",
  sender: "demo",
  token: "dev",
  template: "Yolla {code}",
};
const phone = "+998900000000";
const ok = { ok: true, result: { request_id: "sample" } };
const sms = { id: "sample", status: "waiting" };
for (
  const [desc, route, responses, expected, n] of [
    ["telegram accepts", "telegram", [ok, ok], "telegram", 2],
    ["unreachable number", "telegram", [{ ok: false }, sms], "sms", 2],
    ["declined", "telegram", [ok, { ok: false }, sms], "sms", 3],
    ["resend via Eskiz", "sms", [sms], "sms", 1],
    [
      "do not send twice after ambiguous response",
      "telegram",
      [ok, null],
      null,
      2,
    ],
    ["failed SMS", "sms", [{ status: "error" }], null, 1],
    ["quota", "blocked", [], null, 0],
    ["RPC unavailable", undefined, [], null, 0],
  ] as const
) {
  Deno.test(desc, async () => {
    let calls = 0;
    const send: typeof fetch = (_url, init) => {
      if (
        init?.body instanceof URLSearchParams &&
        (init.body.get("mobile_phone") !== phone.slice(1) ||
          init.body.get("message") !== "Yolla 012345")
      ) throw Error("incorrect payload");
      return Promise.resolve(Response.json(responses[calls++]));
    };
    const actual = await deliver(phone, "012345", route, conf, send);
    if (actual !== expected || calls !== n) {
      throw Error("unexpected route or send count");
    }
  });
}
Deno.test("no international SMS, no missing template and no malformed code", async () => {
  for (
    const [number, code, template] of [["+15551234567", "123456", "{code}"], [
      phone,
      "1234",
      "",
    ], [phone, "bad", "{code}"]]
  ) {
    let calls = 0;
    await deliver(
      number,
      code,
      "sms",
      { ...conf, telegram: null, template },
      () => {
        calls++;
        return Promise.resolve(Response.json(sms));
      },
    );
    if (calls !== 0) throw Error("unexpected paid request");
  }
});

for (
  const [status, useSms] of [[400, true], [408, false], [502, false]] as const
) {
  Deno.test(`Telegram send HTTP ${status} respects delivery uncertainty`, async () => {
    const attempts: string[] = [];
    const result = await deliver(phone, "012345", "telegram", conf, (url) => {
      const endpoint = new URL(String(url));
      attempts.push(endpoint.hostname);
      if (endpoint.pathname === "/checkSendAbility") {
        return Promise.resolve(Response.json(ok));
      }
      if (endpoint.hostname === "notify.eskiz.uz") {
        return Promise.resolve(Response.json(sms));
      }
      return Promise.resolve(Response.json({ ok: false }, { status }));
    });
    if (
      result !== (useSms ? "sms" : null) || attempts.length !== (useSms ? 3 : 2)
    ) {
      throw new Error("unexpected fallback");
    }
  });
}
