// Runs inside the disposable Auth container's network namespace. Only local
// GoTrue and PostgREST get real HTTP calls. Never log the test phone or OTP.
import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import { once } from "node:events";
import { createHmac } from "node:crypto";

const json64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const header = json64({ alg: "HS256", typ: "JWT" });
const body = json64({
  role: "service_role",
  exp: Math.floor(Date.now() / 1000) + 180,
});
const sig = createHmac("sha256", process.env.TEST_JWT_SECRET)
  .update(header + "." + body)
  .digest("base64url");
const local = {
  SEND_SMS_HOOK_SECRET: process.env.TEST_SMS_SECRET,
  SUPABASE_URL: "http://rest:3000",
  SUPABASE_SERVICE_ROLE_KEY: [header, body, sig].join("."),
  TELEGRAM_GATEWAY_TOKEN: "fake",
  ESKIZ_SENDER: "demo",
  ESKIZ_TOKEN: "fake",
  ESKIZ_OTP_TEMPLATE: "Test {code}",
};
let hook, code, accepted, recipient;
globalThis.Deno = {
  env: { get: (k) => local[k] },
  serve: (fn) => {
    hook = fn;
  },
};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = new URL(url);
  if (
    u.origin === "http://rest:3000" &&
    u.pathname === "/rest/v1/rpc/reserve_otp_delivery"
  ) {
    return realFetch("http://rest:3000/rpc/reserve_otp_delivery", opts);
  }
  if (u.pathname === "/rest/v1/rpc/integration_secret")
    return Response.json(null);
  if (u.hostname === "gatewayapi.telegram.org") {
    const data = JSON.parse(opts.body);
    if (u.pathname === "/checkSendAbility" && data.phone_number.endsWith("2"))
      return Response.json({ ok: false });
    if (u.pathname === "/sendVerificationMessage") {
      code = data.code;
      recipient = data.phone_number;
      accepted = "telegram";
    }
    return Response.json({ ok: true, result: { request_id: "stub" } });
  }
  if (u.hostname === "notify.eskiz.uz") {
    recipient = "+" + opts.body.get("mobile_phone");
    code = opts.body.get("message").split(" ")[1];
    accepted = "sms";
    return Response.json({ id: "stub", status: "waiting" });
  }
  throw Error("Non-local transport blocked");
};
await import("../../functions/send-sms-hook/index.ts");
const server = createServer(async (req, res) => {
  let raw = "";
  for await (const part of req) raw += part;
  try {
    const result = await hook(
      new Request("http://localhost:9998/sms", {
        method: "POST",
        headers: req.headers,
        body: raw,
      }),
    );
    res.writeHead(result.status, { "content-type": "application/json" });
    res.end(await result.text());
  } catch {
    res.writeHead(500);
    res.end();
  }
});
server.listen(9998, "127.0.0.1");
await once(server, "listening");
async function request(path, data, accessToken, method = "POST") {
  const res = await realFetch("http://127.0.0.1:9999/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: "Bearer " + accessToken } : {}),
    },
    body: JSON.stringify(data),
  });
  const out = await res.json();
  assert.equal(
    res.ok,
    true,
    path + " status " + res.status + " " + (out.error_code ?? ""),
  );
  return out;
}
try {
  for (const [phone, expected] of [
    ["+998900000001", "telegram"],
    ["+998900000002", "sms"],
  ]) {
    code = undefined;
    accepted = undefined;
    await request("otp", { phone, channel: "sms", create_user: true });
    assert.equal(accepted, expected);
    assert.ok(recipient === phone);
    assert.ok(typeof code === "string" && code.length === 6);
    const session = await request("verify", {
      phone,
      type: "sms",
      token: code,
    });
    assert.ok(session.access_token && session.user.phone_confirmed_at);
    console.log(
      "✓ GoTrue signed HTTP hook and confirmed phone session via simulated " +
        expected,
    );
  }
  const account = await request("signup", {
    email: "change-phone@example.com",
    password: crypto.randomUUID(),
  });
  assert.ok(account.access_token);
  const credentials = {
    email: "replace-phone@example.com",
    password: crypto.randomUUID(),
  };
  await request(
    "admin/users",
    {
      ...credentials,
      phone: "+998900000004",
      phone_confirm: true,
      email_confirm: true,
    },
    local.SUPABASE_SERVICE_ROLE_KEY,
  );
  const existing = await request("token?grant_type=password", credentials);
  assert.ok(existing.user.phone?.endsWith("004"));
  for (const [source, phone] of [
    [account, "+998900000003"],
    [existing, "+998900000005"],
  ]) {
    code = recipient = undefined;
    await request("user", { phone }, source.access_token, "PUT");
    assert.ok(recipient === phone && code, "Code must go to the new number");
    const changed = await request("verify", {
      phone,
      type: "phone_change",
      token: code,
    });
    assert.ok(
      changed.user.id === source.user.id && changed.user.phone_confirmed_at,
    );
    assert.ok(changed.user.phone.replace(/^\+/, "") === phone.slice(1));
  }
  console.log(
    "✓ Phone change verifies the new number and preserves the original account",
  );
} finally {
  server.close();
}
