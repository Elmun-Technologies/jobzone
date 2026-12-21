// Run through run.sh. The only credentials used are local user sessions.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const auth = "http://127.0.0.1:55321";
const rest = "http://127.0.0.1:55322";

async function request(path, session, body, method = body ? "POST" : "GET") {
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
  const result = await response.json();
  if (!response.ok) {
    throw new Error(
      `${method} ${path}: HTTP ${response.status} ${result.code ?? ""} ${result.message ?? result.msg ?? ""}`,
    );
  }
  return result;
}

async function register(role) {
  const credentials = {
    email: `${role.replace("_", "-")}-${randomUUID()}@example.com`,
    password: randomUUID(),
  };
  const signup = await request(`${auth}/signup`, null, {
    ...credentials,
    data: { role, locale: "uz" },
  });
  const session = await request(
    `${auth}/token?grant_type=password`,
    null,
    credentials,
  );
  assert.ok(session.access_token);
  assert.equal(session.user.id, signup.user.id);
  const user = await request(`${auth}/user`, session);
  assert.equal(user.email, credentials.email);
  return session;
}

const employer = await register("employer");
const seeker = await register("job_seeker");
assert.notEqual(employer.user.id, seeker.user.id);
console.log("✓ Two independent signups, password sign-ins and user sessions");

const [company] = await request(`${rest}/companies?select=id`, employer, {
  name: "Test Transport",
  slug: "test-transport",
  owner_id: employer.user.id,
});
const [category] = await request(
  `${rest}/job_categories?is_active=eq.true&select=id&limit=1`,
  employer,
);
const [job] = await request(`${rest}/jobs?select=id`, employer, {
  company_id: company.id,
  posted_by: employer.user.id,
  title: "Haydovchi",
  city: "Toshkent",
  category_id: category.id,
  status: "open",
  require_cover_letter: true,
});
const feed = `${rest}/job_feed?select=id&status=eq.open&id=eq.${job.id}`;
assert.deepEqual(await request(feed, null), [{ id: job.id }]);
console.log("✓ Employer published and a signed-out visitor found the vacancy");

const [application] = await request(`${rest}/applications?select=id`, seeker, {
  job_id: job.id,
  applicant_id: seeker.user.id,
  cover_letter: "Salom",
});
const outcome = `${rest}/applications?id=eq.${application.id}&select=current_status`;
assert.deepEqual(await request(outcome, employer), [
  { current_status: "submitted" },
]);
for (const status of ["interview", "offer", "hired"]) {
  await request(`${rest}/application_status_history?select=id`, employer, {
    application_id: application.id,
    changed_by: employer.user.id,
    status,
  });
  assert.deepEqual(await request(outcome, seeker), [
    { current_status: status },
  ]);
}
console.log(
  "✓ Employer received an application and candidate saw interview, offer and hire",
);

await request(
  `${rest}/jobs?select=id&id=eq.${job.id}`,
  employer,
  { status: "closed" },
  "PATCH",
);
assert.deepEqual(await request(feed, null), []);
assert.deepEqual(await request(outcome, seeker), [{ current_status: "hired" }]);
console.log(
  "✓ Closed vacancy left the public feed and the candidate retained the outcome",
);
