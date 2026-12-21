import assert from "node:assert/strict";
import { register, request, rest } from "./client.mjs";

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

const base = {
  company_id: company.id,
  posted_by: employer.user.id,
  title: "Водитель",
  city: "Toshkent",
  category_id: category.id,
  status: "open",
};
const [held] = await request(`${rest}/jobs?select=id,status`, employer, {
  ...base,
  description: "Oldindan to‘lov kerak.",
});
assert.equal(held.status, "draft");
assert.deepEqual(
  await request(`${rest}/job_feed?select=id&id=eq.${held.id}`, null),
  [],
);
const [newJob] = await request(`${rest}/jobs?select=id,status`, employer, base);
assert.equal(newJob.status, "open");
assert.deepEqual(
  await request(
    `${rest}/job_search_feed?select=id&id=eq.${newJob.id}&search_text=like.*driver*`,
    null,
  ),
  [{ id: newJob.id }],
);
const [candidate] = await request(`${rest}/applications?select=id`, seeker, {
  job_id: newJob.id,
  applicant_id: seeker.user.id,
});
const slot = new Date(Date.now() + 86400000).toISOString();
await request(`${rest}/rpc/interview_reply`, employer, {
  p_application: candidate.id,
  p_action: "offer",
  p_slots: [slot],
});
const [proposal] = await request(`${rest}/rpc/hiring_inbox`, seeker, {
  employer: false,
});
assert.equal(proposal.state, "offered");
await request(`${rest}/rpc/interview_reply`, seeker, {
  p_application: candidate.id,
  p_action: "accept",
  p_revision: proposal.revision,
  p_time: slot,
});
const [accepted] = await request(`${rest}/rpc/hiring_inbox`, employer, {
  employer: true,
});
assert.equal(accepted.state, "accepted");
assert.equal(Date.parse(accepted.chosen), Date.parse(slot));
console.log("✓ Reviewed publication, multilingual matching and two-party booking");
