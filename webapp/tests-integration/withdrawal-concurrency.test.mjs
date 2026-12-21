// Run via scripts/test-withdrawal-concurrency.sh (or `pnpm test:db-concurrency`
// in webapp/). Provisions an isolated throwaway Postgres cluster, applies the
// full migration chain with minimal Supabase SQL stubs, and tests
// genuine multi-connection row-lock serialization. Not a substitute for
// staging verification of pg_net, Edge Functions, Auth/PostgREST, or Flutter.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { after, before, beforeEach, test } from "node:test";
import pg from "pg";

const { Client } = pg;
const migrationsDir = new URL("../../supabase/migrations/", import.meta.url);

const app = "00000000-0000-0000-0000-000000000001";
const applicant = "00000000-0000-0000-0000-000000000002";
const employer = "00000000-0000-0000-0000-000000000003";
const job = "00000000-0000-0000-0000-000000000004";
const company = "00000000-0000-0000-0000-000000000005";
const applicant2 = "00000000-0000-0000-0000-000000000006";
const outsider = "00000000-0000-0000-0000-000000000007";
const applicant2Resume = "00000000-0000-0000-0000-000000000008";
const outsiderResume = "00000000-0000-0000-0000-000000000009";
const job2 = "00000000-0000-0000-0000-000000000010";

const admin = new Client();
const observer = new Client();
let a;
let b;
let aPid;
let bPid;

before(async () => {
  if (!process.env.PGHOST?.includes("jobzone-concurrency.")) {
    throw new Error(
      "Use scripts/test-withdrawal-concurrency.sh with a disposable cluster",
    );
  }
  await Promise.all([admin.connect(), observer.connect()]);

  await admin.query(`
    create role authenticator noinherit login;
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create role supabase_auth_admin nologin;
    grant anon, authenticated, service_role to authenticator;

    create schema if not exists extensions;
    create schema if not exists auth;
    create schema if not exists storage;
    create schema if not exists net;
    grant usage on schema public, extensions, auth, storage
      to anon, authenticated, service_role;
    alter default privileges in schema public
      grant select, insert, update, delete on tables
      to anon, authenticated, service_role;
    alter default privileges in schema public
      grant usage, select on sequences
      to anon, authenticated, service_role;
    alter default privileges in schema public
      grant execute on functions
      to anon, authenticated, service_role;

    create table auth.users (
      id uuid primary key default gen_random_uuid(),
      email text,
      phone text,
      phone_confirmed_at timestamptz,
      email_confirmed_at timestamptz,
      raw_user_meta_data jsonb not null default '{}'::jsonb,
      raw_app_meta_data jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create function auth.role() returns text language sql stable as $$
      select coalesce(
        nullif(current_setting('request.jwt.claim.role', true), ''),
        current_user
      )
    $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(
        nullif(current_setting('request.jwt.claims', true), '')::jsonb,
        '{}'::jsonb
      )
    $$;
    grant execute on function auth.uid(), auth.role(), auth.jwt()
      to anon, authenticated, service_role;

    create table storage.buckets (
      id text primary key,
      name text not null,
      public boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets(id),
      name text not null,
      owner uuid,
      owner_id text,
      created_at timestamptz default now()
    );
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[]
      language sql immutable as $$
      select string_to_array(trim(leading '/' from name), '/')
    $$;

    create function net.http_post(
      url text,
      body jsonb default '{}'::jsonb,
      params jsonb default '{}'::jsonb,
      headers jsonb default '{}'::jsonb,
      timeout_milliseconds int default 5000
    ) returns bigint language sql as $$
      select 1::bigint
    $$;

    alter database postgres set search_path = public, extensions;
    set search_path = public, extensions;
  `);

  const files = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  assert(
    files.includes("0088_application_insert_validation.sql") &&
      files.includes("0089_withdrawal_status_integrity.sql") &&
      files.includes("0090_application_status_notification_guard.sql"),
    "Expected migrations 0088, 0089 and 0090 to be present",
  );
  for (const file of files) {
    const raw = await readFile(new URL(file, migrationsDir), "utf8");
    const sql = raw.replace(
      /create\s+extension\s+if\s+not\s+exists\s+pg_(net|cron)[^;]*;/gi,
      "-- external extension stubbed for local Postgres test",
    );
    await admin.query(sql);
  }

  a = new Client({ user: "authenticator" });
  b = new Client({ user: "authenticator" });
  await Promise.all([a.connect(), b.connect()]);
  aPid = (await a.query("select pg_backend_pid() as pid")).rows[0].pid;
  bPid = (await b.query("select pg_backend_pid() as pid")).rows[0].pid;
  assert.notEqual(aPid, bPid);
});

beforeEach(async () => {
  await Promise.all([a.query("rollback"), b.query("rollback")]);
  await admin.query(`
    truncate
      public.payment_transactions,
      public.wallet_transactions,
      public.promotion_orders,
      public.content_reports,
      public.notifications,
      public.conversations,
      public.application_status_history,
      public.applications,
      public.resumes,
      public.jobs,
      public.companies,
      auth.users
    restart identity cascade
  `);
  await admin.query(
    `insert into auth.users (id, email) values
      ($1, 'applicant@example.com'),
      ($2, 'employer@example.com'),
      ($3, 'applicant2@example.com'),
      ($4, 'outsider@example.com')`,
    [applicant, employer, applicant2, outsider],
  );
  await admin.query(
    "insert into public.companies (id, owner_id, name, slug) values ($1, $2, 'Yolla Test Co', 'yollla-test-co')",
    [company, employer],
  );
  await admin.query(
    `insert into public.jobs (id, company_id, posted_by, title, description, status)
     values
       ($1, $3, $4, 'Warehouse Coordinator', 'Shift role', 'open'),
       ($2, $3, $4, 'Forklift Operator', 'Day shift', 'open')`,
    [job, job2, company, employer],
  );
  await admin.query(
    `insert into public.resumes (id, profile_id, title, file_path)
     values
       ($1, $2, 'Applicant 2 CV', $5),
       ($3, $4, 'Outsider CV', $6)`,
    [
      applicant2Resume,
      applicant2,
      outsiderResume,
      outsider,
      `${applicant2}/cv.pdf`,
      `${outsider}/cv.pdf`,
    ],
  );
  await admin.query(
    "insert into public.applications (id, job_id, applicant_id) values ($1, $2, $3)",
    [app, job, applicant],
  );
});

after(async () => {
  await Promise.allSettled([a?.end(), b?.end(), observer.end(), admin.end()]);
});

async function setListingPayment(required) {
  await admin.query(
    `insert into public.platform_settings (key, value)
     values ('listing_payment', jsonb_build_object('required', $1::boolean))
     on conflict (key) do update set value = excluded.value`,
    [required],
  );
}

async function beginAuth(client, userId) {
  await client.query("begin");
  await client.query("set local role authenticated");
  await client.query(
    "select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true)",
    [userId],
  );
}

async function beginAnon(client) {
  await client.query("begin");
  await client.query("set local role anon");
  await client.query(
    "select set_config('request.jwt.claim.role', 'anon', true), set_config('request.jwt.claim.sub', '', true)",
  );
}

async function waitBlocked(blockedPid, blockerPid) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const { rows } = await observer.query(
      "select $1::int = any(pg_blocking_pids($2::int)) as blocked",
      [blockerPid, blockedPid],
    );
    if (rows[0].blocked) return;
    await delay(20);
  }
  throw new Error(
    "The competing transaction did not wait on the expected lock",
  );
}

const withdraw = (client, id = app) =>
  client.query("select public.withdraw_application($1)", [id]);

const insertHistory = (client, status, userId = employer, id = app) =>
  client.query(
    "insert into public.application_status_history(application_id, status, changed_by) values ($1, $2, $3)",
    [id, status, userId],
  );

async function snapshot(id = app) {
  const result = await admin.query(
    "select current_status from public.applications where id = $1",
    [id],
  );
  const history = await admin.query(
    "select status from public.application_status_history where application_id = $1 order by changed_at, ctid",
    [id],
  );
  return {
    status: result.rows[0].current_status,
    history: history.rows.map((row) => row.status),
  };
}

test("full migration chain enforces 0073 + 0088 insert guards across anon, web and mobile formats", async () => {
  await admin.query(
    `update public.jobs
     set require_cover_letter = true,
         screening_questions = '[
           {"id":"q_bool","type":"yesno","required":true},
           {"id":"q_choice","type":"choice","required":true,"options":["day","night"]}
         ]'::jsonb
     where id = $1`,
    [job],
  );

  await beginAnon(a);
  await assert.rejects(
    a.query(
      "insert into public.applications (job_id, applicant_id) values ($1, $2)",
      [job, applicant2],
    ),
    { code: "42501" },
  );
  await a.query("rollback");

  await beginAuth(a, outsider);
  await assert.rejects(
    a.query(
      "insert into public.applications (job_id, applicant_id, resume_id) values ($1, $2, $3)",
      [job, applicant2, outsiderResume],
    ),
    { code: "42501" },
  );
  await a.query("rollback");

  await beginAuth(a, applicant2);
  await assert.rejects(
    a.query(
      `insert into public.applications (job_id, applicant_id, resume_id, cover_letter, answers)
       values ($1, $2, $3, 'Ready for shift', '{"q_bool":true,"q_choice":"day"}'::jsonb)`,
      [job, applicant2, outsiderResume],
    ),
    { code: "P0001", message: "application_invalid_resume" },
  );
  await a.query("rollback");

  // Mobile sends boolean yes/no; 0073 clamps any forged initial status to submitted.
  await beginAuth(a, applicant2);
  const insertedMobile = await a.query(
    `insert into public.applications (job_id, applicant_id, resume_id, cover_letter, answers, current_status)
     values ($1, $2, $3, 'Ready for shift', '{"q_bool":true,"q_choice":"day"}'::jsonb, 'hired')
     returning id, current_status`,
    [job, applicant2, applicant2Resume],
  );
  await a.query("commit");
  assert.equal(insertedMobile.rows[0].current_status, "submitted");
  assert.deepEqual(await snapshot(insertedMobile.rows[0].id), {
    status: "submitted",
    history: ["submitted"],
  });

  // Web sends "yes"/"no" strings for yes/no questions.
  await admin.query(
    `update public.jobs
     set require_cover_letter = true,
         screening_questions = '[{"id":"q_web","type":"yesno","required":true}]'::jsonb
     where id = $1`,
    [job2],
  );
  await beginAuth(a, applicant2);
  const insertedWeb = await a.query(
    `insert into public.applications (job_id, applicant_id, cover_letter, answers)
     values ($1, $2, 'Web cover letter', '{"q_web":"no"}'::jsonb)
     returning id`,
    [job2, applicant2],
  );
  await a.query("commit");
  assert.deepEqual(await snapshot(insertedWeb.rows[0].id), {
    status: "submitted",
    history: ["submitted"],
  });

  const counts = await admin.query(
    "select applicants_count from public.jobs where id = $1",
    [job],
  );
  assert.equal(counts.rows[0].applicants_count, 2);
});

test("unauthorized status-history writes on a withdrawn application fail with 42501 without leaking status", async () => {
  await beginAuth(a, applicant);
  await withdraw(a);
  await a.query("commit");

  await beginAnon(b);
  await assert.rejects(
    b.query(
      "insert into public.application_status_history(application_id, status) values ($1, 'viewed')",
      [app],
    ),
    { code: "42501" },
  );
  await b.query("rollback");

  for (const unauthorizedUser of [outsider, applicant]) {
    await beginAuth(b, unauthorizedUser);
    await assert.rejects(insertHistory(b, "hired", unauthorizedUser), {
      code: "42501",
    });
    await b.query("rollback");
  }

  assert.deepEqual(await snapshot(), {
    status: "withdrawn",
    history: ["submitted", "withdrawn"],
  });
});

test("withdrawal commits first: concurrent employer history insert blocks and fails with application_already_withdrawn", async () => {
  await beginAuth(a, applicant);
  await withdraw(a);
  await beginAuth(b, employer);
  const pending = insertHistory(b, "hired").then(
    () => null,
    (error) => error,
  );
  await waitBlocked(bPid, aPid);
  await a.query("commit");
  const error = await pending;
  assert.equal(error?.code, "P0001");
  assert.equal(error?.message, "application_already_withdrawn");
  await b.query("rollback");
  assert.deepEqual(await snapshot(), {
    status: "withdrawn",
    history: ["submitted", "withdrawn"],
  });
});

test("employer cannot directly update an application before or during withdrawal", async () => {
  // Since 0102, RLS excludes all rows for a direct UPDATE. No row lock
  // should be requested, even while withdrawal holds one.
  await beginAuth(b, employer);
  await b.query("set local lock_timeout = '2s'");
  const tryHire = async () => {
    const result = await b.query(
      "update public.applications set current_status = 'hired' where id = $1",
      [app],
    );
    assert.equal(result.rowCount, 0);
  };
  await tryHire();
  await beginAuth(a, applicant);
  await withdraw(a);
  await tryHire();
  await a.query("commit");
  await tryHire();
  await b.query("commit");
  assert.deepEqual(await snapshot(), {
    status: "withdrawn",
    history: ["submitted", "withdrawn"],
  });
});

for (const finalStatus of ["hired", "rejected"]) {
  test(`employer ${finalStatus} commits first: concurrent withdrawal blocks and preserves final outcome`, async () => {
    await beginAuth(a, employer);
    await insertHistory(a, finalStatus);

    await beginAuth(b, applicant);
    const pending = withdraw(b).then(
      () => null,
      (error) => error,
    );
    await waitBlocked(bPid, aPid);
    await a.query("commit");

    const error = await pending;
    assert.equal(error?.code, "P0001");
    assert.equal(error?.message, "application_withdrawal_final_status");
    await b.query("rollback");

    assert.deepEqual(await snapshot(), {
      status: finalStatus,
      history: ["submitted", finalStatus],
    });
  });
}

test("employer non-final update commits first: waiting withdrawal succeeds and remains idempotent", async () => {
  await beginAuth(a, employer);
  await insertHistory(a, "interview");

  await beginAuth(b, applicant);
  const pending = withdraw(b).then(
    () => null,
    (error) => error,
  );
  await waitBlocked(bPid, aPid);
  await a.query("commit");

  assert.equal(await pending, null);
  await b.query("commit");

  // Repeat withdrawal on a committed withdrawn row is a clean no-op.
  await beginAuth(b, applicant);
  await withdraw(b);
  await b.query("commit");

  assert.deepEqual(await snapshot(), {
    status: "withdrawn",
    history: ["submitted", "interview", "withdrawn"],
  });

  // 0090: neither initial submission nor withdrawal self-notifies; only the
  // employer's transition to 'interview' created an application_update row.
  const notifications = await admin.query(
    `select data ->> 'status' as status
     from public.notifications
     where recipient_id = $1 and type = 'application_update'`,
    [applicant],
  );
  assert.deepEqual(
    notifications.rows.map((row) => row.status),
    ["interview"],
  );
});

test("closing a vacancy notifies active waiting applicants and skips withdrawn applications", async () => {
  await beginAuth(a, applicant2);
  await a.query(
    "insert into public.applications (job_id, applicant_id) values ($1, $2)",
    [job, applicant2],
  );
  await a.query("commit");

  await beginAuth(a, applicant);
  await withdraw(a);
  await a.query("commit");

  await beginAuth(b, employer);
  await b.query("update public.jobs set status = 'closed' where id = $1", [
    job,
  ]);
  await b.query("commit");

  const closedNotices = await admin.query(
    `select recipient_id
     from public.notifications
     where type = 'application_update'
       and data ->> 'event' = 'job_closed'
     order by recipient_id`,
  );
  assert.deepEqual(
    closedNotices.rows.map((row) => row.recipient_id),
    [applicant2],
  );
});

test("concurrent 1:1 conversation provisioning from opposite sides serializes and creates exactly one thread", async () => {
  await beginAuth(a, applicant);
  const first = await a.query(
    "select public.get_or_create_direct_conversation($1) as id",
    [employer],
  );

  await beginAuth(b, employer);
  const pending = b.query(
    "select public.get_or_create_direct_conversation($1) as id",
    [applicant],
  );

  await waitBlocked(bPid, aPid);
  await a.query("commit");

  const second = await pending;
  await b.query("commit");

  assert.equal(second.rows[0].id, first.rows[0].id);

  const totalConvos = await admin.query(
    "select count(*)::int as n from public.conversations",
  );
  assert.equal(totalConvos.rows[0].n, 1);
});

test("concurrent fresh save_my_resume calls serialize on profile lock and get_applicant_resume reads educations.is_current", async () => {
  await beginAuth(a, applicant);
  const first = await a.query(
    "select public.save_my_resume($1::jsonb) as res",
    [
      JSON.stringify({
        expect_fresh: true,
        positions: ["Warehouse Coordinator"],
        full_name: "First Tab Seeker",
        experience_level: "1_3",
        desired_pay_min: 5500000,
        desired_pay_currency: "UZS",
        educations: [
          {
            school: "Tashkent Logistics College",
            degree: "Diploma",
            field: "Supply Chain",
            start_date: "2023-09-01",
            is_current: true,
          },
        ],
        experiences: [
          {
            title: "Warehouse Assistant",
            company_name: "East Gate",
            start_date: "2022-01-01",
            end_date: "2024-01-01",
            is_current: false,
          },
        ],
      }),
    ],
  );
  assert.deepEqual(first.rows[0].res, { ok: true });

  await beginAuth(b, applicant);
  const pendingSecond = b.query(
    "select public.save_my_resume($1::jsonb) as res",
    [
      JSON.stringify({
        expect_fresh: true,
        positions: ["Forklift Operator"],
        full_name: "Second Stale Tab",
        experience_level: "none",
        educations: [],
        experiences: [],
      }),
    ],
  );

  await waitBlocked(bPid, aPid);
  await a.query("commit");

  const second = await pendingSecond;
  await b.query("commit");
  assert.deepEqual(second.rows[0].res, { conflict: true });

  // `beforeEach` seeds (job, applicant) in public.applications — verify employer's
  // get_applicant_resume(uuid) reads educations.is_current cleanly on real Postgres.
  await beginAuth(b, employer);
  const cv = await b.query("select public.get_applicant_resume($1) as res", [
    applicant,
  ]);
  await b.query("commit");

  assert.equal(cv.rows[0].res.desired_pay_min, 5500000);
  assert.equal(cv.rows[0].res.educations.length, 1);
  assert.equal(
    cv.rows[0].res.educations[0].school,
    "Tashkent Logistics College",
  );
  assert.equal(cv.rows[0].res.educations[0].is_current, true);
});

test("migration 0094 deduplicates concurrent open content_reports and aggregates cross-employer worker_reliability_summary", async () => {
  await beginAuth(a, applicant);
  await beginAuth(b, applicant);

  await a.query(
    `insert into public.content_reports (reporter_id, target_type, target_id, reason, details)
     values ($1, 'job', $2, 'scam', '  suspicious deposit  ')`,
    [applicant, job],
  );

  const pendingDup = b
    .query(
      `insert into public.content_reports (reporter_id, target_type, target_id, reason)
       values ($1, 'job', $2, 'spam')`,
      [applicant, job],
    )
    .then(
      () => ({ ok: true }),
      (err) => ({ ok: false, code: err.code }),
    );

  await waitBlocked(bPid, aPid);
  await a.query("commit");

  const dupResult = await pendingDup;
  await b.query("rollback");
  assert.deepEqual(dupResult, { ok: false, code: "23505" });

  const openCount = await admin.query(
    `select count(*)::int as n, max(details) as details
     from public.content_reports
     where reporter_id = $1 and target_type = 'job' and target_id = $2 and status = 'open'`,
    [applicant, job],
  );
  assert.equal(openCount.rows[0].n, 1);
  assert.equal(openCount.rows[0].details, "suspicious deposit");

  // Second employer (`outsider`) posts a job, `applicant` applies, and both
  // employers review `applicant`. `outsider` sees aggregated 2-employer summary
  // without seeing `employer`'s raw review text.
  const company2 = "00000000-0000-0000-0000-000000000901";
  const outsiderJob = "00000000-0000-0000-0000-000000000902";
  await admin.query(
    `insert into public.companies (id, owner_id, name, slug)
     values ($1, $2, 'Second Logistics', 'second-logistics')`,
    [company2, outsider],
  );
  await admin.query(
    `insert into public.jobs (id, company_id, posted_by, title, status)
     values ($1, $2, $3, 'Night Dispatcher', 'open')`,
    [outsiderJob, company2, outsider],
  );
  await admin.query(
    `insert into public.applications (job_id, applicant_id) values ($1, $2)`,
    [outsiderJob, applicant],
  );

  await beginAuth(a, employer);
  await a.query(
    `insert into public.worker_reviews (worker_id, author_id, job_id, rating, reliability, body)
     values ($1, $2, $3, 5, 5, 'Private employer 1 note')`,
    [applicant, employer, job],
  );
  await a.query("commit");

  await beginAuth(b, outsider);
  await b.query(
    `insert into public.worker_reviews (worker_id, author_id, job_id, rating, reliability, body)
     values ($1, $2, $3, 3, 5, 'Private employer 2 note')`,
    [applicant, outsider, outsiderJob],
  );
  const summary = await b.query(
    `select review_count::int as cnt, avg_rating::float as avg_r, reliability_score
     from public.worker_reliability_summary
     where worker_id = $1`,
    [applicant],
  );
  const visibleRaw = await b.query(
    `select author_id from public.worker_reviews where worker_id = $1`,
    [applicant],
  );
  await b.query("commit");

  assert.equal(summary.rows.length, 1);
  assert.equal(summary.rows[0].cnt, 2);
  assert.equal(summary.rows[0].avg_r, 4);
  assert.equal(summary.rows[0].reliability_score, 88);
  assert.deepEqual(
    visibleRaw.rows.map((r) => r.author_id),
    [outsider],
  );
});

// ---------------------------------------------------------------------------
// 12. Wallet, listing-tier paywall, and gateway concurrency (0095):
//     - two simultaneous first-publish attempts on a brand-new company serialize
//       on `companies FOR UPDATE` so only ONE gets the free first vacancy and
//       the second fails with `payment_required`
//     - two simultaneous `buy_promotion` wallet spends serialize on the company
//       advisory lock so the wallet balance can never go negative
//     - mid-checkout tier switch mints a distinct `order_id`, Payme active-order
//       unique index rejects concurrent duplicate `state = 1` txns (`23505`),
//       and a cancelled sibling gateway callback never wipes out a paid order.
// ---------------------------------------------------------------------------
test("0095 serializes parallel free-first-vacancy publishes, wallet spends, and gateway settlements", async () => {
  const freshOwner = "00000000-0000-0000-0000-000000000950";
  const freshCompany = "00000000-0000-0000-0000-000000000951";
  const draft1 = "00000000-0000-0000-0000-000000000952";
  const draft2 = "00000000-0000-0000-0000-000000000953";
  const draft3 = "00000000-0000-0000-0000-000000000954";

  await admin.query(
    `insert into auth.users (id, email) values ($1, 'fresh-owner@test.local')`,
    [freshOwner],
  );
  await admin.query(
    `insert into public.companies (id, owner_id, name, slug)
     values ($1, $2, 'Fresh Ventures', 'fresh-ventures')`,
    [freshCompany, freshOwner],
  );
  await admin.query(
    `insert into public.jobs (id, company_id, posted_by, title, status) values
       ($1, $4, $5, 'Parallel Draft 1', 'draft'),
       ($2, $4, $5, 'Parallel Draft 2', 'draft'),
       ($3, $4, $5, 'Parallel Draft 3', 'draft')`,
    [draft1, draft2, draft3, freshCompany, freshOwner],
  );

  // The paid-listing rule only exists while it is switched on (0100 made
  // posting free by default); this test exercises that paid path.
  await setListingPayment(true);

  // 12a: Parallel free-first-vacancy race.
  await beginAuth(a, freshOwner);
  await beginAuth(b, freshOwner);

  await a.query(`update public.jobs set status = 'open' where id = $1`, [draft1]);

  const bFreeAttempt = b
    .query(`update public.jobs set status = 'open' where id = $1`, [draft2])
    .then(
      () => ({ ok: true }),
      (err) => ({ ok: false, message: err.message }),
    );

  await waitBlocked(bPid, aPid);
  await a.query("commit");

  const bFreeOutcome = await bFreeAttempt;
  await b.query("rollback");
  assert.equal(bFreeOutcome.ok, false);
  assert.match(bFreeOutcome.message, /payment_required/);

  // 12b: Parallel wallet spend race (80 000 UZS balance vs two 79 900 Brend purchases).
  await admin.query(
    `insert into public.wallet_transactions (company_id, kind, amount_uzs, status, completed_at)
     values ($1, 'topup', 80000, 'completed', now())`,
    [freshCompany],
  );

  await beginAuth(a, freshOwner);
  await beginAuth(b, freshOwner);

  await a.query(`select public.buy_promotion($1, 'tier_brand')`, [draft2]);

  const bSpendAttempt = b
    .query(`select public.buy_promotion($1, 'tier_brand')`, [draft3])
    .then(
      () => ({ ok: true }),
      (err) => ({ ok: false, message: err.message }),
    );

  await waitBlocked(bPid, aPid);
  await a.query("commit");

  const bSpendOutcome = await bSpendAttempt;
  await b.query("rollback");
  assert.equal(bSpendOutcome.ok, false);
  assert.match(bSpendOutcome.message, /insufficient_funds/);

  const balCheck = await admin.query(
    `select coalesce(sum(amount_uzs), 0)::int as bal
     from public.wallet_transactions
     where company_id = $1 and status = 'completed'`,
    [freshCompany],
  );
  assert.equal(balCheck.rows[0].bal, 100);

  // 12c: Mid-checkout tier switch + Payme active-order index + sibling cancel immunity.
  await beginAuth(a, freshOwner);
  const ord1 = await a.query(
    `select * from public.create_listing_order($1, 'tier_standard')`,
    [draft3],
  );
  await a.query("commit");
  const order1Id = ord1.rows[0].order_id;
  assert.equal(Number(ord1.rows[0].amount_uzs), 39900);

  const p1 = await admin.query(
    `insert into public.payment_transactions
       (provider, provider_txn_id, order_id, order_kind, amount_uzs, state, create_time)
     values ('payme', 'pm-race-1', $1, 'promotion', 39900, 1, 1700000000000)
     returning id`,
    [order1Id],
  );

  await assert.rejects(
    admin.query(
      `insert into public.payment_transactions
         (provider, provider_txn_id, order_id, order_kind, amount_uzs, state, create_time)
       values ('payme', 'pm-race-2', $1, 'promotion', 39900, 1, 1700000000005)`,
      [order1Id],
    ),
    { code: "23505" },
  );

  await beginAuth(b, freshOwner);
  const ord2 = await b.query(
    `select * from public.create_listing_order($1, 'tier_premium')`,
    [draft3],
  );
  await b.query("commit");
  assert.notEqual(ord2.rows[0].order_id, order1Id);

  // Settling order1 (39 900) opens draft3 with boost_kind = null (NOT premium!).
  await admin.query(`update public.payment_transactions set state = 2 where id = $1`, [
    p1.rows[0].id,
  ]);
  await admin.query(`select public.gateway_settle_order($1, 'paid', $2)`, [
    order1Id,
    p1.rows[0].id,
  ]);
  await admin.query(
    `select public.gateway_settle_order($1, 'cancelled', 'rahmat-late-cancel')`,
    [order1Id],
  );

  const finalCheck = await admin.query(
    `select j.status as job_status, j.boost_kind, o.status as order_status
     from public.jobs j
     join public.promotion_orders o on o.id = $2
     where j.id = $1`,
    [draft3, order1Id],
  );
  assert.equal(finalCheck.rows[0].job_status, "open");
  assert.equal(finalCheck.rows[0].boost_kind, null);
  assert.equal(finalCheck.rows[0].order_status, "paid");

  await setListingPayment(false);
});

test("0100 free listings: 2nd+ vacancy and a due scheduled draft go live without payment; switch restores the paywall", async () => {
  const owner = "00000000-0000-0000-0000-000000001000";
  const comp = "00000000-0000-0000-0000-000000001001";
  const j1 = "00000000-0000-0000-0000-000000001002";
  const j2 = "00000000-0000-0000-0000-000000001003";
  const j3 = "00000000-0000-0000-0000-000000001004";
  const j4 = "00000000-0000-0000-0000-000000001005";

  // beforeEach's `truncate auth.users cascade` also empties platform_settings
  // (updated_by → profiles), so this covers the no-row case: still free.
  await admin.query(`delete from public.platform_settings where key = 'listing_payment'`);
  const fallback = await admin.query(`select public.listing_payment_required() as req`);
  assert.equal(fallback.rows[0].req, false);

  await admin.query(
    `insert into auth.users (id, email) values ($1, 'free-owner@test.local')`,
    [owner],
  );
  await admin.query(
    `insert into public.companies (id, owner_id, name, slug)
     values ($1, $2, 'Free Ventures', 'free-ventures')`,
    [comp, owner],
  );
  await admin.query(
    `insert into public.jobs (id, company_id, posted_by, title, status, publish_at) values
       ($1, $5, $6, 'Free 1', 'draft', null),
       ($2, $5, $6, 'Free 2', 'draft', null),
       ($3, $5, $6, 'Free 3 scheduled', 'draft', now() - interval '1 minute'),
       ($4, $5, $6, 'Free 4', 'draft', null)`,
    [j1, j2, j3, j4, comp, owner],
  );

  await beginAuth(a, owner);
  await a.query(`update public.jobs set status = 'open' where id = $1`, [j1]);
  await a.query(`update public.jobs set status = 'open' where id = $1`, [j2]);
  await a.query("commit");

  const published = await admin.query(`select public.publish_due_jobs() as n`);
  assert.ok(published.rows[0].n >= 1);

  const states = await admin.query(
    `select id, status, first_published_at is not null as stamped
       from public.jobs where id = any($1::uuid[]) order by title`,
    [[j1, j2, j3]],
  );
  for (const row of states.rows) {
    assert.equal(row.status, "open");
    assert.equal(row.stamped, true);
  }

  await setListingPayment(true);
  await beginAuth(a, owner);
  await assert.rejects(
    a.query(`update public.jobs set status = 'open' where id = $1`, [j4]),
    /payment_required/,
  );
  await a.query("rollback");
  await setListingPayment(false);
});

test("13. parallel complete_telegram_link token race + catch-all channel uniqueness + account deletion orphan-job closure", async () => {
  const empDel = "00000000-0000-0000-0000-000000000701";
  const coDel = "00000000-0000-0000-0000-000000000702";
  const jobDelOpen = "00000000-0000-0000-0000-000000000703";
  const jobDelSched = "00000000-0000-0000-0000-000000000704";
  const catTg = "00000000-0000-0000-0000-000000000705";

  // 13a: Parallel complete_telegram_link race on a single one-time token +
  // atomic reassignment of a Telegram chat_id previously bound to another profile.
  await admin.query(
    `insert into public.telegram_links (profile_id, telegram_chat_id, username)
     values ($1, '99887766', 'old_holder')
     on conflict (profile_id) do update set telegram_chat_id = '99887766'`,
    [applicant],
  );

  await beginAuth(a, applicant2);
  const tokRes = await a.query(`select public.start_telegram_link() as tok`);
  await a.query("commit");
  const token = tokRes.rows[0].tok;
  assert.match(token, /^[0-9a-f]{32}$/);

  await a.query("begin");
  await a.query(`set local role service_role`);
  await b.query("begin");
  await b.query(`set local role service_role`);

  const firstRedeem = await a.query(
    `select public.complete_telegram_link($1, '99887766', 'new_holder') as ok`,
    [token],
  );
  assert.equal(firstRedeem.rows[0].ok, true);

  const secondRedeemPromise = b
    .query(
      `select public.complete_telegram_link($1, '99887766', 'new_holder') as ok`,
      [token],
    )
    .then((r) => r.rows[0].ok);

  await waitBlocked(bPid, aPid);
  await a.query("commit");

  const secondRedeem = await secondRedeemPromise;
  await b.query("commit");
  assert.equal(secondRedeem, false);

  const linkCheck = await admin.query(
    `select profile_id, telegram_chat_id, username from public.telegram_links where telegram_chat_id = '99887766'`,
  );
  assert.equal(linkCheck.rows.length, 1);
  assert.equal(linkCheck.rows[0].profile_id, applicant2);

  // 13b: Parallel catch-all (region IS NULL) admin_upsert_telegram_channel race.
  await admin.query(
    `insert into public.job_categories (id, name, slug)
     values ($1, 'Payvandchi', 'welder-race')`,
    [catTg],
  );

  const beginAdmin = async (client) => {
    await client.query("begin");
    await client.query(`set local role authenticated`);
    await client.query(
      `select
         set_config('request.jwt.claim.role', 'authenticated', true),
         set_config('request.jwt.claim.sub', $1, true),
         set_config('request.jwt.claims', json_build_object('sub', $1, 'app_metadata', json_build_object('role', 'admin'))::text, true)`,
      [employer],
    );
  };

  await beginAdmin(a);
  await beginAdmin(b);

  await a.query(
    `select public.admin_upsert_telegram_channel(null, $1, '', '@welder_uz_1', 'Welder 1', true)`,
    [catTg],
  );

  const dupChannelAttempt = b
    .query(
      `select public.admin_upsert_telegram_channel(null, $1, null, '@welder_uz_2', 'Welder 2', true)`,
      [catTg],
    )
    .then(
      () => ({ ok: true }),
      (err) => ({ ok: false, code: err.code }),
    );

  await waitBlocked(bPid, aPid);
  await a.query("commit");

  const dupOutcome = await dupChannelAttempt;
  await b.query("rollback");
  assert.equal(dupOutcome.ok, false);
  assert.equal(dupOutcome.code, "23505");

  // 13c: Malformed signup role clamps to job_seeker; employer account deletion
  // cascades owner_id -> NULL and closes orphaned open/scheduled jobs.
  await admin.query(
    `insert into auth.users (id, email, raw_user_meta_data)
     values ($1, 'orphan-emp@yollla.uz', '{"role":"INVALID_ROLE"}')`,
    [empDel],
  );
  const roleCheck = await admin.query(
    `select role, preferred_locale from public.profiles where id = $1`,
    [empDel],
  );
  assert.equal(roleCheck.rows[0].role, "job_seeker");
  assert.equal(roleCheck.rows[0].preferred_locale, "uz");

  await admin.query(
    `insert into public.companies (id, owner_id, name, slug) values ($1, $2, 'Closing Co', 'closing-co-0096')`,
    [coDel, empDel],
  );
  await admin.query(
    `insert into public.jobs (id, company_id, title, description, status, publish_at) values
       ($1, $3, 'Orphan Open', 'Desc 1', 'open', null),
       ($2, $3, 'Orphan Scheduled', 'Desc 2', 'draft', now() + interval '1 day')`,
    [jobDelOpen, jobDelSched, coDel],
  );

  await admin.query(`delete from auth.users where id = $1`, [empDel]);

  const closedJobs = await admin.query(
    `select id, status, publish_at from public.jobs where company_id = $1 order by id`,
    [coDel],
  );
  assert.deepEqual(closedJobs.rows, [
    { id: jobDelOpen, status: "closed", publish_at: null },
    { id: jobDelSched, status: "closed", publish_at: null },
  ]);
});

test("14. parallel register_my_device FCM handoff + parallel invite_candidate advisory lock + non-UUID Storage RLS safety", async () => {
  // 14a: Parallel register_my_device handoff on a shared physical phone FCM token.
  await beginAuth(a, applicant);
  await beginAuth(b, applicant2);

  await a.query(`select public.register_my_device('fcm-race-token-0097', 'mobile')`);

  const bRegister = b
    .query(`select public.register_my_device('fcm-race-token-0097', 'mobile')`)
    .then(() => ({ ok: true }));

  await waitBlocked(bPid, aPid);
  await a.query("commit");
  await bRegister;
  await b.query("commit");

  const devRows = await admin.query(
    `select profile_id from public.devices where fcm_token = 'fcm-race-token-0097'`,
  );
  assert.equal(devRows.rows.length, 1);
  assert.equal(devRows.rows[0].profile_id, applicant2);

  // 14b: Parallel invite_candidate double-tap serialization -> exactly ONE notification!
  // A new seeker is private until they opt in. Exercise the rejection
  // first, then race the same two invitations after the user opts in.
  await admin.query("update public.profiles set role = 'job_seeker' where id = $1", [outsider]);
  await beginAuth(a, employer);
  await assert.rejects(
    a.query("select public.invite_candidate($1, $2)", [job2, outsider]),
    /candidate_not_available/,
  );
  await a.query("rollback");
  await beginAuth(a, outsider);
  await a.query("update public.profiles set is_open_to_work = true where id = $1", [outsider]);
  await a.query("commit");

  await beginAuth(a, employer);
  await beginAuth(b, employer);

  await a.query(`select public.invite_candidate($1, $2)`, [job2, outsider]);

  const bInvite = b
    .query(`select public.invite_candidate($1, $2)`, [job2, outsider])
    .then(() => ({ ok: true }));

  await waitBlocked(bPid, aPid);
  await a.query("commit");
  await bInvite;
  await b.query("commit");

  const inviteNotes = await admin.query(
    `select count(*)::int as n
       from public.notifications
      where recipient_id = $1
        and type = 'job_match'
        and data->>'job_id' = $2
        and data->>'invited' = 'true'`,
    [outsider, job2],
  );
  assert.equal(inviteNotes.rows[0].n, 1);

  // 14c: Storage RLS does NOT throw 22P02 when .emptyFolderPlaceholder exists in certificates/chat-attachments.
  await admin.query(
    `grant select on storage.objects to authenticated;
     insert into storage.objects (bucket_id, name) values
       ('certificates', '.emptyFolderPlaceholder'),
       ('chat-attachments', '.emptyFolderPlaceholder')`,
  );
  await beginAuth(a, employer);
  const storageRows = await a.query(
    `select name from storage.objects where bucket_id in ('certificates', 'chat-attachments')`,
  );
  await a.query("commit");
  assert.equal(storageRows.rows.length, 0);
});

test("15. auth.users OTP phone_confirmed_at sync + verified-phone anti-spoofing + multi-call admin_broadcast", async () => {
  // 15a: Confirming phone on auth.users via UPDATE atomically stamps profiles.phone_verified_at & +E.164 phone.
  await admin.query(
    `update auth.users
        set phone = '998901234567',
            phone_confirmed_at = now()
      where id = $1`,
    [applicant],
  );

  const synced = await admin.query(
    `select phone, (phone_verified_at is not null) as verified
       from public.profiles where id = $1`,
    [applicant],
  );
  assert.deepEqual(synced.rows[0], {
    phone: "+998901234567",
    verified: true,
  });

  // 15b: Reformatting the SAME phone as authenticated preserves phone_verified_at.
  await beginAuth(a, applicant);
  await a.query(
    `update public.profiles set phone = '90 123 45 67' where id = $1`,
    [applicant],
  );
  await a.query("commit");

  const reformatted = await admin.query(
    `select phone, (phone_verified_at is not null) as verified
       from public.profiles where id = $1`,
    [applicant],
  );
  assert.deepEqual(reformatted.rows[0], {
    phone: "90 123 45 67",
    verified: true,
  });

  // 15c: Changing phone to a DIFFERENT unverified number immediately clears phone_verified_at.
  await beginAuth(b, applicant);
  await b.query(
    `update public.profiles set phone = '+998998887766' where id = $1`,
    [applicant],
  );
  await b.query("commit");

  const spoofCheck = await admin.query(
    `select phone, (phone_verified_at is not null) as verified
       from public.profiles where id = $1`,
    [applicant],
  );
  assert.deepEqual(spoofCheck.rows[0], {
    phone: "+998998887766",
    verified: false,
  });

  // 15d: Two admin_broadcast calls in the same transaction succeed without temp-table collision.
  await a.query("begin");
  await a.query("set local role authenticated");
  await a.query(
    `select
       set_config('request.jwt.claim.role', 'authenticated', true),
       set_config('request.jwt.claim.sub', $1, true),
       set_config('request.jwt.claims', $2, true)`,
    [
      employer,
      JSON.stringify({
        sub: employer,
        role: "authenticated",
        app_metadata: { role: "admin" },
      }),
    ],
  );
  const bc1 = await a.query(
    `select public.admin_broadcast('Broadcast 1', 'Body 1', 'all', null, false) as n`,
  );
  const bc2 = await a.query(
    `select public.admin_broadcast('Broadcast 2', 'Body 2', 'seekers', null, true) as n`,
  );
  await a.query("commit");
  assert.equal(bc1.rows[0].n, 4);
  assert.ok(bc2.rows[0].n >= 1);
});

test("0101 telegram network: main and region channels need no category, one per slot, publicly readable", async () => {
  const cat = "00000000-0000-0000-0000-000000001101";
  await admin.query(`delete from public.telegram_channels`);
  await admin.query(
    `insert into public.job_categories (id, name, slug)
     values ($1, 'Ombor 0101', 'ombor-0101') on conflict (id) do nothing`,
    [cat],
  );

  await admin.query(
    `insert into public.telegram_channels (category_id, region, chat_id, title) values
       (null, null, '@yolla_ish', 'Yolla — ish'),
       (null, 'Samarqand', '@yolla_samarqand', 'Samarqand'),
       ($1, null, '@yolla_ombor', 'Ombor')`,
    [cat],
  );

  await assert.rejects(
    admin.query(
      `insert into public.telegram_channels (category_id, region, chat_id)
       values (null, null, '@second_main')`,
    ),
    { code: "23505" },
  );
  await assert.rejects(
    admin.query(
      `insert into public.telegram_channels (category_id, region, chat_id)
       values (null, 'Samarqand', '@second_samarqand')`,
    ),
    { code: "23505" },
  );
  await admin.query(
    `insert into public.telegram_channels (category_id, region, chat_id)
     values (null, 'Buxoro', '@yolla_buxoro')`,
  );

  await beginAnon(a);
  const visible = await a.query(
    `select chat_id from public.telegram_channels order by chat_id`,
  );
  await a.query("rollback");
  assert.deepEqual(
    visible.rows.map((r) => r.chat_id),
    ["@yolla_buxoro", "@yolla_ish", "@yolla_ombor", "@yolla_samarqand"],
  );
  await admin.query(`delete from public.telegram_channels`);
});

test("0128: simultaneous manager approvals assign a single imported company once", async () => {
  const { rows: [org] } = await admin.query(
    "insert into public.companies (name, slug, import_key) values ('Atlas', 'atlas', 'atlas') returning id",
  );
  async function claim(client, who) {
    await beginAuth(client, who);
    const { rows: [row] } = await client.query(
      "select public.request_company_claim($1, 'HR', 'hr@example.org', 'Corporate directory') as id",
      [org.id],
    );
    await client.query("commit");
    return row.id;
  }
  const one = await claim(a, applicant);
  const two = await claim(b, applicant2);
  async function reviewer(client, who) {
    await beginAuth(client, who);
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: who, app_metadata: { role: "admin" } }),
    ]);
  }
  await reviewer(a, employer);
  await reviewer(b, outsider);
  const approve =
    "select public.review_company_claim($1, true, 'Independent callback confirmed')";
  await a.query(approve, [one]);
  const waiting = b.query(approve, [two]).catch((error) => error);
  await waitBlocked(bPid, aPid);
  await a.query("commit");
  assert.equal((await waiting).message, "claim_not_pending");
  await b.query("rollback");
  const result = await observer.query(
    `select c.owner_id, q.status, p.role
     from public.company_claims q join public.companies c on c.id = q.company_id
     join public.profiles p on p.id = q.applicant_id
     where c.id = $1 order by q.status`,
    [org.id],
  );
  assert.deepEqual(result.rows, [
    { owner_id: applicant, status: "approved", role: "employer" },
    { owner_id: applicant, status: "superseded", role: "job_seeker" },
  ]);
});
