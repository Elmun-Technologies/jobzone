import assert from "node:assert/strict";
import { register, request, rest, signIn, secondFactor } from "./client.mjs";

const firstFactor = await signIn({
  email: "reviewer@example.com",
  password: process.env.TEST_REVIEWER_PASSWORD,
});
assert.equal(firstFactor.user.app_metadata.role, "admin");
assert.equal(await request(rest + "/rpc/is_admin", firstFactor, {}), false);
const reviewer = await secondFactor(firstFactor);
assert.equal(await request(rest + "/rpc/is_admin", reviewer, {}), true);
const applicant = await register("job_seeker");
const rival = await register("employer");
const rpc = (name, user, args = {}) =>
  request(`${rest}/rpc/${name}`, user, args);
const mine = (user) => rpc("my_company_claims", user);
const queue = (user, status = "pending") =>
  rpc("admin_company_claims", user, { p_status: status });

const [company] = await rpc("find_claim_companies", applicant, {
  p_name: "Sahro Logistics",
});
assert.equal(company.exact_match, true);
assert.equal(company.claimable, true);
const target = { p_company_id: company.id };
assert.equal(await rpc("is_company_claimable", null, target), true);
await assert.rejects(
  request(`${rest}/companies?select=id`, applicant, {
    name: company.name,
    slug: "sahro-logistics-duplicate",
    owner_id: applicant.user.id,
  }),
  /company_claim_required/,
);

const post = (user) =>
  request(`${rest}/jobs?select=id`, user, {
    company_id: company.id,
    posted_by: user.user.id,
    title: "Dispetcher",
    city: "Toshkent",
    status: "open",
  });
const claim = (user) =>
  rpc("request_company_claim", user, {
    ...target,
    p_position: "HR manager",
    p_contact: user.user.email,
    p_evidence: "https://example.com/company/team",
  });
const decide = (user, id, approve, note) =>
  rpc("review_company_claim", user, {
    p_claim_id: id,
    p_approve: approve,
    p_note: note,
  });

const first = await claim(applicant);
const [pending] = await mine(applicant);
assert.equal(pending.id, first);
assert.equal(pending.status, "pending");
assert.deepEqual(await mine(rival), []);
await assert.rejects(queue(rival), /forbidden|42501/);
await assert.rejects(
  decide(rival, first, true, "Not authorized"),
  /forbidden|42501/,
);
await assert.rejects(post(applicant), /42501/);
const [entry] = await queue(reviewer);
assert.equal(entry.id, first);
assert.equal(entry.applicant_id, applicant.user.id);
assert.equal(entry.contact, applicant.user.email);
assert.equal(entry.evidence, "https://example.com/company/team");
console.log("✓ Pending request is private and grants no posting rights");

const reason = "Please provide a public company registration link";
await decide(reviewer, first, false, reason);
const [rejected] = await mine(applicant);
assert.equal(rejected.status, "rejected");
assert.equal(rejected.reason, reason);
assert.deepEqual(await mine(rival), []);
await assert.rejects(post(applicant), /42501/);

const withdrawn = await claim(rival);
await rpc("cancel_company_claim", rival, { p_claim_id: withdrawn });
assert.equal((await mine(rival))[0].status, "cancelled");
assert.deepEqual(await queue(reviewer), []);

const retry = await claim(applicant);
const competing = await claim(rival);
const note = "Reviewed employer information independently";
await decide(reviewer, retry, true, note);
const applicantHistory = await mine(applicant);
const rivalHistory = await mine(rival);
assert.deepEqual(
  applicantHistory.map((row) => row.id),
  [retry, first],
);
assert.deepEqual(
  rivalHistory.map((row) => row.id),
  [competing, withdrawn],
);
for (const row of [...applicantHistory, ...rivalHistory]) {
  for (const privateField of [
    "review_note",
    "reviewed_by",
    "evidence",
    "contact",
  ]) {
    assert.equal(
      privateField in row,
      false,
      `Unexpected ${privateField} in claim history`,
    );
  }
}
const [approved] = applicantHistory;
assert.equal(approved.status, "approved");
assert.equal(approved.reason, null);
const [superseded] = rivalHistory;
assert.equal(superseded.id, competing);
assert.equal(superseded.status, "superseded");
assert.equal(superseded.reason, null);
const [decision] = await queue(reviewer, "approved");
assert.equal(decision.reviewed_by, reviewer.user.id);
assert.equal(decision.review_note, note);
assert.equal(await rpc("is_company_claimable", null, target), false);
console.log(
  "✓ Rejection reason reaches the applicant and approval notes stay with the reviewer",
);

assert.deepEqual(
  await request(
    `${rest}/profiles?id=eq.${applicant.user.id}&select=role`,
    applicant,
  ),
  [{ role: "employer" }],
);
const [job] = await post(applicant);
assert.deepEqual(
  await request(`${rest}/job_feed?id=eq.${job.id}&select=company_id`, null),
  [{ company_id: company.id }],
);
await assert.rejects(post(rival), /42501/);
console.log(
  "✓ The approved applicant can publish under the original company, the other claimant cannot",
);
