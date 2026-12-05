// @vitest-environment node
// Exercises migration 0094 in PGlite:
//   - cross-employer worker_reliability_summary aggregation + stranger/anon isolation
//   - worker_reviews null-job duplicate guard, self-review block, and exact job ownership
//   - company_reviews & company_rating_summary self-review block + blocked-company isolation
//   - company_gallery, company_people, and company_follows blocked-company guards
//   - content_reports anti-forgery, missing-target 23503, duplicate open-report 23505,
//     and admin_resolve_report note trimming + re-report after resolution.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();

const migration0094 = readFileSync(
  new URL(
    "../../supabase/migrations/0094_companies_reviews_follows_and_reports.sql",
    import.meta.url,
  ),
  "utf8",
);

const employerA = "00000000-0000-0000-0000-000000000101";
const employerB = "00000000-0000-0000-0000-000000000102";
const workerX = "00000000-0000-0000-0000-000000000103";
const strangerC = "00000000-0000-0000-0000-000000000104";
const adminUser = "00000000-0000-0000-0000-000000000105";

const companyA = "00000000-0000-0000-0000-000000000201";
const companyB = "00000000-0000-0000-0000-000000000202";
const jobA = "00000000-0000-0000-0000-000000000301";
const jobA2 = "00000000-0000-0000-0000-000000000302";
const jobB = "00000000-0000-0000-0000-000000000303";

async function asAuth<T>(
  userId: string,
  run: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query(
      "select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true)",
      [userId],
    );
    return run(tx);
  });
}

async function asAnon<T>(
  run: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role anon");
    await tx.query(
      "select set_config('request.jwt.claim.role', 'anon', true), set_config('request.jwt.claim.sub', '', true)",
    );
    return run(tx);
  });
}

beforeAll(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;

    create table public.profiles (
      id uuid primary key,
      full_name text,
      is_admin boolean not null default false
    );
    alter table public.profiles enable row level security;

    create function public.is_admin() returns boolean
      language sql stable security definer set search_path = public as $$
      select coalesce(
        (select is_admin from public.profiles where id = auth.uid()),
        false
      );
    $$;

    create table public.admin_audit_log (
      id bigserial primary key,
      actor_id uuid,
      action text not null,
      target_type text not null,
      target_id text not null,
      meta jsonb not null default '{}'::jsonb
    );

    create function public.admin_audit(
      p_action text,
      p_target_type text,
      p_target_id text,
      p_meta jsonb default '{}'::jsonb
    ) returns void language plpgsql security definer set search_path = public as $$
    begin
      insert into public.admin_audit_log (actor_id, action, target_type, target_id, meta)
      values (auth.uid(), p_action, p_target_type, p_target_id, coalesce(p_meta, '{}'::jsonb));
    end;
    $$;

    create table public.companies (
      id uuid primary key default gen_random_uuid(),
      name text not null,
      slug text unique not null,
      owner_id uuid references public.profiles(id) on delete set null,
      blocked_at timestamptz
    );
    alter table public.companies enable row level security;
    create policy "companies readable by all" on public.companies
      for select using (blocked_at is null);
    create policy "companies write owner" on public.companies
      for all to authenticated
      using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

    create table public.company_gallery (
      id uuid primary key default gen_random_uuid(),
      company_id uuid not null references public.companies(id) on delete cascade,
      media_url text not null,
      sort_order int not null default 0
    );
    alter table public.company_gallery enable row level security;
    create policy "company_gallery readable by all" on public.company_gallery for select using (true);

    create table public.company_people (
      id uuid primary key default gen_random_uuid(),
      company_id uuid not null references public.companies(id) on delete cascade,
      name text not null,
      is_recruiter boolean not null default false
    );
    alter table public.company_people enable row level security;
    create policy "company_people readable by all" on public.company_people for select using (true);

    create table public.company_follows (
      profile_id uuid not null references public.profiles(id) on delete cascade,
      company_id uuid not null references public.companies(id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key (profile_id, company_id)
    );
    alter table public.company_follows enable row level security;
    create policy "company_follows own" on public.company_follows
      for all to authenticated
      using (auth.uid() = profile_id) with check (auth.uid() = profile_id);

    create table public.jobs (
      id uuid primary key default gen_random_uuid(),
      company_id uuid not null references public.companies(id) on delete cascade,
      posted_by uuid references public.profiles(id) on delete set null,
      title text not null,
      status text not null default 'open',
      blocked_at timestamptz
    );
    alter table public.jobs enable row level security;
    create policy "jobs open readable by all" on public.jobs
      for select using (status = 'open' and blocked_at is null);

    create function public.is_job_owner(p_job_id uuid) returns boolean
      language sql stable security definer set search_path = public as $$
      select exists (
        select 1 from public.jobs j
        left join public.companies c on c.id = j.company_id
        where j.id = p_job_id
          and (j.posted_by = auth.uid() or c.owner_id = auth.uid())
      );
    $$;

    create table public.applications (
      id uuid primary key default gen_random_uuid(),
      job_id uuid not null references public.jobs(id) on delete cascade,
      applicant_id uuid not null references public.profiles(id) on delete cascade,
      unique (job_id, applicant_id)
    );
    alter table public.applications enable row level security;
    create policy "applications read own" on public.applications
      for select to authenticated
      using (applicant_id = auth.uid() or public.is_job_owner(job_id));

    create table public.company_reviews (
      id uuid primary key default gen_random_uuid(),
      company_id uuid not null references public.companies(id) on delete cascade,
      author_id uuid not null references public.profiles(id) on delete cascade,
      rating int not null check (rating between 1 and 5),
      title text,
      body text,
      pros text,
      cons text,
      job_title text,
      hidden_at timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      unique (company_id, author_id)
    );
    alter table public.company_reviews enable row level security;

    create table public.worker_reviews (
      id uuid primary key default gen_random_uuid(),
      worker_id uuid not null references public.profiles(id) on delete cascade,
      author_id uuid not null references public.profiles(id) on delete cascade,
      job_id uuid references public.jobs(id) on delete set null,
      rating int not null check (rating between 1 and 5),
      reliability int check (reliability is null or reliability between 1 and 5),
      body text,
      hidden_at timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      unique (worker_id, author_id, job_id)
    );
    alter table public.worker_reviews enable row level security;
    create policy "worker_reviews readable by authenticated" on public.worker_reviews
      for select to authenticated
      using (
        public.is_admin()
        or auth.uid() = author_id
        or (auth.uid() = worker_id and hidden_at is null)
      );

    create view public.company_rating_summary with (security_invoker = true) as
      select company_id, round(avg(rating)::numeric, 2) as avg_rating, count(*) as review_count
      from public.company_reviews where hidden_at is null group by company_id;

    create view public.worker_reliability_summary with (security_invoker = true) as
      select worker_id,
             round(avg(rating)::numeric, 2) as avg_rating,
             round(avg(reliability)::numeric, 2) as avg_reliability,
             count(*) as review_count,
             round((coalesce(avg(rating), 0) * 0.6 + coalesce(avg(reliability), avg(rating), 0) * 0.4) * 20)::int as reliability_score
      from public.worker_reviews where hidden_at is null group by worker_id;

    create table public.content_reports (
      id bigint generated always as identity primary key,
      reporter_id uuid references public.profiles(id) on delete set null,
      target_type text not null check (target_type in ('job', 'company', 'review')),
      target_id uuid not null,
      reason text not null check (reason in (
        'spam', 'scam', 'misleading', 'discrimination', 'illegal',
        'inappropriate', 'personal_info', 'other'
      )),
      details varchar(500),
      status text not null default 'open'
        check (status in ('open', 'reviewed', 'dismissed', 'action_taken')),
      admin_note text,
      resolved_at timestamptz,
      resolved_by uuid references public.profiles(id) on delete set null,
      created_at timestamptz not null default now()
    );
    alter table public.content_reports enable row level security;
    create policy "own reports readable" on public.content_reports
      for select to authenticated using (reporter_id = auth.uid());
    create policy "admins see all reports" on public.content_reports
      for select to authenticated using (public.is_admin());
    create policy "users file own reports" on public.content_reports
      for insert to authenticated with check (reporter_id = auth.uid());

    grant usage on schema public, auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    grant select on public.companies, public.company_gallery, public.company_people,
      public.jobs, public.company_reviews, public.company_rating_summary to anon, authenticated;
    grant select, insert, update, delete on public.company_reviews, public.worker_reviews,
      public.company_follows to authenticated;
    grant select on public.applications to authenticated;
    grant select, insert on public.content_reports to authenticated;
  `);

  await db.exec(migration0094);
  // Re-grant select on recreated views so PostgREST roles match Supabase defaults.
  await db.exec(`
    grant select on public.company_rating_summary to anon, authenticated;
  `);
});

beforeEach(async () => {
  await db.exec(`
    reset role;
    truncate
      public.admin_audit_log,
      public.content_reports,
      public.worker_reviews,
      public.company_reviews,
      public.company_follows,
      public.company_gallery,
      public.company_people,
      public.applications,
      public.jobs,
      public.companies,
      public.profiles
      restart identity cascade;
  `);

  await db.query(
    `insert into public.profiles (id, full_name, is_admin) values
      ($1, 'Employer A', false),
      ($2, 'Employer B', false),
      ($3, 'Worker X', false),
      ($4, 'Stranger C', false),
      ($5, 'Admin User', true)`,
    [employerA, employerB, workerX, strangerC, adminUser],
  );
  await db.query(
    `insert into public.companies (id, name, slug, owner_id, blocked_at) values
      ($1, 'Alpha Co', 'alpha-co', $3, null),
      ($2, 'Beta Co', 'beta-co', $4, null)`,
    [companyA, companyB, employerA, employerB],
  );
  await db.query(
    `insert into public.jobs (id, company_id, posted_by, title, status) values
      ($1, $4, $6, 'Driver A1', 'open'),
      ($2, $4, $6, 'Driver A2 (unapplied)', 'open'),
      ($3, $5, $7, 'Courier B1', 'open')`,
    [jobA, jobA2, jobB, companyA, companyB, employerA, employerB],
  );
  await db.query(
    `insert into public.applications (job_id, applicant_id) values
      ($1, $3),
      ($2, $3)`,
    [jobA, jobB, workerX],
  );
});

afterAll(async () => {
  await db.close();
});

describe("migration 0094 — companies, reviews, follows, and content reports", () => {
  it("aggregates cross-employer worker_reliability_summary for hiring recruiters while hiding raw bodies and blocking strangers/anon", async () => {
    await asAuth(employerA, async (tx) => {
      await tx.query(
        `insert into public.worker_reviews (worker_id, author_id, job_id, rating, reliability, body)
         values ($1, $2, $3, 5, 5, 'Confidential note from Employer A')`,
        [workerX, employerA, jobA],
      );
    });
    await asAuth(employerB, async (tx) => {
      await tx.query(
        `insert into public.worker_reviews (worker_id, author_id, job_id, rating, reliability, body)
         values ($1, $2, $3, 3, 4, 'Note from Employer B')`,
        [workerX, employerB, jobB],
      );
    });

    // Employer B sees aggregated reputation across BOTH employers (A + B),
    // yet still cannot read Employer A's raw review body.
    const seenByB = await asAuth(employerB, async (tx) => {
      const summary = await tx.query<{
        review_count: string | number;
        avg_rating: string;
        avg_reliability: string;
        reliability_score: number;
      }>(
        `select review_count, avg_rating, avg_reliability, reliability_score
         from public.worker_reliability_summary where worker_id = $1`,
        [workerX],
      );
      const raw = await tx.query<{ author_id: string }>(
        `select author_id from public.worker_reviews where worker_id = $1`,
        [workerX],
      );
      return { summary: summary.rows, raw: raw.rows };
    });

    expect(seenByB.summary).toHaveLength(1);
    expect(Number(seenByB.summary[0].review_count)).toBe(2);
    expect(Number(seenByB.summary[0].avg_rating)).toBe(4);
    expect(Number(seenByB.summary[0].avg_reliability)).toBe(4.5);
    expect(seenByB.summary[0].reliability_score).toBe(84);
    expect(seenByB.raw.map((r) => r.author_id)).toEqual([employerB]);

    // Unrelated stranger sees zero rows; anon is denied SELECT on the view.
    const seenByStranger = await asAuth(strangerC, async (tx) =>
      tx.query(
        `select * from public.worker_reliability_summary where worker_id = $1`,
        [workerX],
      ),
    );
    expect(seenByStranger.rows).toHaveLength(0);

    await expect(
      asAnon((tx) =>
        tx.query(`select * from public.worker_reliability_summary`),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("blocks duplicate null-job worker_reviews, wrong-job reviews, and self-reviews", async () => {
    await asAuth(employerA, async (tx) => {
      await tx.query(
        `insert into public.worker_reviews (worker_id, author_id, job_id, rating)
         values ($1, $2, null, 4)`,
        [workerX, employerA],
      );
    });

    // Second null-job review by the same employer for the same worker fails 23505.
    await expect(
      asAuth(employerA, (tx) =>
        tx.query(
          `insert into public.worker_reviews (worker_id, author_id, job_id, rating)
           values ($1, $2, null, 1)`,
          [workerX, employerA],
        ),
      ),
    ).rejects.toMatchObject({ code: "23505" });

    // Employer A cannot attach a review to jobA2 (which workerX never applied to) or jobB.
    await expect(
      asAuth(employerA, (tx) =>
        tx.query(
          `insert into public.worker_reviews (worker_id, author_id, job_id, rating)
           values ($1, $2, $3, 5)`,
          [workerX, employerA, jobA2],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      asAuth(employerA, (tx) =>
        tx.query(
          `insert into public.worker_reviews (worker_id, author_id, job_id, rating)
           values ($1, $2, $3, 5)`,
          [workerX, employerA, jobB],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });

    // Even if employerA had a legacy self-application, self-review is blocked.
    await db.query(
      `insert into public.applications (job_id, applicant_id) values ($1, $2)`,
      [jobA, employerA],
    );
    await expect(
      asAuth(employerA, (tx) =>
        tx.query(
          `insert into public.worker_reviews (worker_id, author_id, job_id, rating)
           values ($1, $1, $2, 5)`,
          [employerA, jobA],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("prevents company owners from self-reviewing and hides blocked companies across reviews, rating summary, gallery, people, and new follows", async () => {
    // Legacy self-application does NOT let employerA review their own companyA.
    await db.query(
      `insert into public.applications (job_id, applicant_id) values ($1, $2)`,
      [jobA, employerA],
    );
    await expect(
      asAuth(employerA, (tx) =>
        tx.query(
          `insert into public.company_reviews (company_id, author_id, rating, body)
           values ($1, $2, 5, 'Best company ever!')`,
          [companyA, employerA],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });

    // Legitimate applicant workerX writes a review, and companyA has gallery + people.
    await asAuth(workerX, async (tx) => {
      await tx.query(
        `insert into public.company_reviews (company_id, author_id, rating, body)
         values ($1, $2, 5, 'Great team')`,
        [companyA, workerX],
      );
    });
    await db.query(
      `insert into public.company_gallery (company_id, media_url) values ($1, 'https://img.test/1.jpg')`,
      [companyA],
    );
    await db.query(
      `insert into public.company_people (company_id, name, is_recruiter) values ($1, 'Dilnoza', true)`,
      [companyA],
    );

    // Block companyA (as moderation RPC would).
    await db.query(
      `update public.companies set blocked_at = now() where id = $1`,
      [companyA],
    );

    const anonReads = await asAnon(async (tx) => {
      const reviews = await tx.query(
        `select id from public.company_reviews where company_id = $1`,
        [companyA],
      );
      const ratings = await tx.query(
        `select * from public.company_rating_summary where company_id = $1`,
        [companyA],
      );
      const gallery = await tx.query(
        `select id from public.company_gallery where company_id = $1`,
        [companyA],
      );
      const people = await tx.query(
        `select id from public.company_people where company_id = $1`,
        [companyA],
      );
      return {
        reviews: reviews.rows.length,
        ratings: ratings.rows.length,
        gallery: gallery.rows.length,
        people: people.rows.length,
      };
    });
    expect(anonReads).toEqual({
      reviews: 0,
      ratings: 0,
      gallery: 0,
      people: 0,
    });

    // Following a blocked company is rejected by RLS.
    await expect(
      asAuth(strangerC, (tx) =>
        tx.query(
          `insert into public.company_follows (profile_id, company_id) values ($1, $2)`,
          [strangerC, companyA],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("enforces content_reports anti-forgery, target existence (23503), open-report deduplication (23505), and admin resolution", async () => {
    // 1. Forging status / admin_note on insert is rejected by WITH CHECK.
    await expect(
      asAuth(workerX, (tx) =>
        tx.query(
          `insert into public.content_reports
             (reporter_id, target_type, target_id, reason, status, admin_note)
           values ($1, 'job', $2, 'scam', 'dismissed', 'forged')`,
          [workerX, jobA],
        ),
      ),
    ).rejects.toMatchObject({ code: "42501" });

    // 2. Non-existent target_id raises 23503.
    await expect(
      asAuth(workerX, (tx) =>
        tx.query(
          `insert into public.content_reports (reporter_id, target_type, target_id, reason)
           values ($1, 'company', '00000000-0000-0000-0000-000000000999', 'scam')`,
          [workerX],
        ),
      ),
    ).rejects.toMatchObject({ code: "23503" });

    // 3. Valid report trims blank details to null, and duplicate open report fails 23505.
    const inserted = await asAuth(workerX, async (tx) => {
      const res = await tx.query<{ id: string; details: string | null }>(
        `insert into public.content_reports (reporter_id, target_type, target_id, reason, details)
         values ($1, 'job', $2, 'scam', '   ')
         returning id, details`,
        [workerX, jobA],
      );
      return res.rows[0];
    });
    expect(inserted.details).toBeNull();

    await expect(
      asAuth(workerX, (tx) =>
        tx.query(
          `insert into public.content_reports (reporter_id, target_type, target_id, reason)
           values ($1, 'job', $2, 'spam')`,
          [workerX, jobA],
        ),
      ),
    ).rejects.toMatchObject({ code: "23505" });

    // 4. Admin resolves the report (trimming note); user can subsequently file a new open report.
    await asAuth(adminUser, async (tx) => {
      await tx.query(
        `select public.admin_resolve_report($1::bigint, 'reviewed', '  verified clean  ')`,
        [inserted.id],
      );
    });

    const resolved = await db.query<{ status: string; admin_note: string }>(
      `select status, admin_note from public.content_reports where id = $1::bigint`,
      [inserted.id],
    );
    expect(resolved.rows[0]).toEqual({
      status: "reviewed",
      admin_note: "verified clean",
    });

    const secondOpen = await asAuth(workerX, (tx) =>
      tx.query<{ id: string }>(
        `insert into public.content_reports (reporter_id, target_type, target_id, reason)
         values ($1, 'job', $2, 'misleading')
         returning id`,
        [workerX, jobA],
      ),
    );
    expect(secondOpen.rows).toHaveLength(1);
  });
});
