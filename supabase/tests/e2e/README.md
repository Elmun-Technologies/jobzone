# Hiring and company claims through Supabase Auth and PostgREST

Run from the repository root with Node.js 22+, Docker Compose v2 and curl.
The test binds IPv4 loopback ports 55321 and 55322.

```bash
bash supabase/tests/e2e/run.sh
```

The runner starts a fresh Compose project, applies the database migrations
and seed, and removes its containers and volumes on exit. It ignores hosted
project credentials. PostgreSQL stays inside the Compose network. The test
creates synthetic accounts through GoTrue with email auto-confirmed, signs in with
passwords and uses each access token for the corresponding API calls.

An employer creates a company and vacancy. A guest discovers the job, a seeker
applies, and the employer moves that application through interview, offer and
hire. Each transition is checked from the candidate session. Closing the job
must remove it from public discovery and preserve the hiring outcome.

A second scenario imports an employer from a synthetic vacancy via
`import_vacancy`. Two users claim the company and a third user reviews the
requests. The fixture grants that reviewer the admin role in server-owned
app metadata. A fresh password sign-in obtains a new session for decisions.
The test checks private review details, rejection and retry, competing claims,
and posting rights before and after approval.

This exercises the HTTP APIs, database permissions and triggers. Storage,
outgoing HTTP and realtime publication use the SQL test harness. The test
does not check mail delivery, OAuth, SMS, UI, or live payment providers.
For the transactional SQL journey with required screening answers, timeline
entries and notification checks, run `bash supabase/tests/db/run.sh`.
