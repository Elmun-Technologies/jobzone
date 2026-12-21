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
