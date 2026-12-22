// Run through run.sh. The only credentials used are local user sessions.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const auth = "http://127.0.0.1:55321";
export const rest = "http://127.0.0.1:55322";

export async function request(
  path,
  session,
  body,
  method = body ? "POST" : "GET",
) {
  const response = await fetch(path, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    headers: {
      ...(session && { authorization: "Bearer " + session.access_token }),
      "content-type": "application/json",
      prefer: "return=representation",
    },
    body: JSON.stringify(body),
  });
  if (response.status === 204) return;
  const result = await response.json();
  if (!response.ok) {
    throw new Error(
      `${method} ${path}: HTTP ${response.status} ${result.code ?? ""} ${result.message ?? result.msg ?? ""}`,
    );
  }
  return result;
}

export async function register(
  role,
  credentials = {
    email: `${role.replace("_", "-")}-${randomUUID()}@example.com`,
    password: randomUUID(),
  },
) {
  const signup = await request(`${auth}/signup`, null, {
    ...credentials,
    data: { role, locale: "uz" },
  });
  const session = await signIn(credentials);
  assert.equal(session.user.id, signup.user.id);
  return session;
}

export async function signIn(credentials) {
  const session = await request(
    `${auth}/token?grant_type=password`,
    null,
    credentials,
  );
  assert.ok(session.access_token);
  const user = await request(`${auth}/user`, session);
  assert.equal(user.email, credentials.email);
  return session;
}

// Exercise the same GoTrue enrollment/challenge flow as the admin UI.
// The test account and authenticator exist only in the disposable stack.
export async function secondFactor(session) {
  const { createHmac } = await import("node:crypto");
  const factor = await request(auth + "/factors", session, { factor_type: "totp" });
  const url = auth + "/factors/" + factor.id;
  const challenge = await request(url + "/challenge", session, {});
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = Array.from(factor.totp.secret.replace(/=+$/, ""), c =>
    alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const code = String((mac.readUInt32BE(mac.at(-1) & 15) & 0x7fffffff) % 1000000).padStart(6,"0");
  return request(url + "/verify", session, {challenge_id: challenge.id, code});
}
