// @vitest-environment node
// Exercises migration 0093 (+ 0087 applicant resume RPC) in PGlite:
//   - educations.is_current column + get_applicant_resume(uuid) runtime execution
//   - owner-only SELECT RLS on projects / volunteer_experiences / awards
//   - recommended_jobs() dismissed_jobs exclusion + ILIKE wildcard escaping
//   - recommended_candidates(uuid) blocked job/company + suspended profile filtering
//   - atomic save_my_resume(jsonb): conflict detection, mobile column preservation,
//     foreign-row protection, and full transactional rollback on invalid input.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();

const migration0082 = readFileSync(
  new URL(
    "../../supabase/migrations/0082_resume_positions_and_location.sql",
    import.meta.url,
  ),
  "utf8",
);
const migration0087 = readFileSync(
  new URL(
    "../../supabase/migrations/0087_applicant_resume_scoped_rpc.sql",
    import.meta.url,
  ),
  "utf8",
);
const migration0093 = readFileSync(
  new URL(
    "../../supabase/migrations/0093_profile_resume_and_cv_hardening.sql",
    import.meta.url,
  ),
  "utf8",
);

const seeker = "00000000-0000-0000-0000-000000000041";
const recruiter = "00000000-0000-0000-0000-000000000042";
const stranger = "00000000-0000-0000-0000-000000000043";
const suspendedSeeker = "00000000-0000-0000-0000-000000000044";
const goodCo = "00000000-0000-0000-0000-000000000051";
const blockedCo = "00000000-0000-0000-0000-000000000052";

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
      headline text,
      avatar_url text,
      phone text,
      city text,
      role text not null default 'job_seeker',
      is_open_to_work boolean not null default true,
      onboarding_complete boolean not null default false,
      worker_verified_at timestamptz,
      availability text,
      suspended_at timestamptz,
      experience_level text check (
        experience_level is null
        or experience_level in ('none', 'under_1', '1_3', '3_5', '5_plus')
      ),
      desired_pay_min numeric,
      desired_pay_currency text default 'UZS',
      languages jsonb not null default '{}'::jsonb,
      summary text,
      summary_ai_generated boolean not null default false
    );
    alter table public.profiles enable row level security;
    create policy "profiles select own" on public.profiles
      for select to authenticated using (auth.uid() = id);
    create policy "profiles update own" on public.profiles
      for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

    create table public.companies (
      id uuid primary key,
      owner_id uuid references public.profiles(id),
      name text not null,
      blocked_at timestamptz
    );

    create table public.jobs (
      id uuid primary key default gen_random_uuid(),
      company_id uuid not null references public.companies(id) on delete cascade,
      posted_by uuid references public.profiles(id),
      title text not null,
      city text,
      region text,
      district text,
      skills_required text[] not null default '{}',
      status text not null default 'open',
      boost_until timestamptz,
      blocked_at timestamptz,
      posted_at timestamptz not null default now()
    );

    create view public.job_feed as
      select
        j.id,
        j.company_id,
        j.title,
        j.city,
        j.region,
        j.district,
        j.skills_required,
        j.status,
        (j.boost_until is not null and j.boost_until > now()) as boost_active,
        j.posted_at
      from public.jobs j
      join public.companies c on c.id = j.company_id
      where j.blocked_at is null and c.blocked_at is null;

    create table public.applications (
      id uuid primary key default gen_random_uuid(),
      job_id uuid not null references public.jobs(id) on delete cascade,
      applicant_id uuid not null references public.profiles(id) on delete cascade
    );

    create table public.dismissed_jobs (
      profile_id uuid not null references public.profiles(id) on delete cascade,
      job_id uuid not null references public.jobs(id) on delete cascade,
      primary key (profile_id, job_id)
    );

    create function public.is_job_owner(p_job_id uuid)
    returns boolean language sql security definer set search_path = public stable as $$
      select exists (
        select 1 from public.jobs j
        join public.companies c on c.id = j.company_id
        where j.id = p_job_id and (j.posted_by = auth.uid() or c.owner_id = auth.uid())
      );
    $$;

    create function public.is_recruiter_of(p_applicant uuid)
    returns boolean language sql security definer set search_path = public stable as $$
      select exists (
        select 1 from public.applications a
        where a.applicant_id = p_applicant and public.is_job_owner(a.job_id)
      );
    $$;

    create view public.applicant_profiles as
      select distinct
        a.applicant_id,
        p.summary,
        p.summary_ai_generated,
        p.languages,
        p.experience_level,
        p.desired_pay_min,
        p.desired_pay_currency
      from public.applications a
      join public.profiles p on p.id = a.applicant_id
      where public.is_job_owner(a.job_id);
    grant select on public.applicant_profiles to authenticated;

    create table public.experiences (
      id uuid primary key default gen_random_uuid(),
      profile_id uuid not null references public.profiles(id) on delete cascade,
      title text not null,
      company_name text,
      employment_type text,
      start_date date,
      end_date date,
      is_current boolean not null default false,
      description text
    );

    create table public.educations (
      id uuid primary key default gen_random_uuid(),
      profile_id uuid not null references public.profiles(id) on delete cascade,
      school text not null,
      degree text,
      field text,
      start_date date,
      end_date date,
      grade text,
      description text
    );

    create table public.certifications (
      id uuid primary key default gen_random_uuid(),
      profile_id uuid not null references public.profiles(id) on delete cascade,
      name text not null,
      issuer text,
      issued_date date,
      expiry_date date,
      file_path text
    );

    create table public.projects (
      id uuid primary key default gen_random_uuid(),
      profile_id uuid not null references public.profiles(id) on delete cascade,
      name text not null
    );

    create table public.volunteer_experiences (
      id uuid primary key default gen_random_uuid(),
      profile_id uuid not null references public.profiles(id) on delete cascade,
      organization text not null
    );

    create table public.awards (
      id uuid primary key default gen_random_uuid(),
      profile_id uuid not null references public.profiles(id) on delete cascade,
      title text not null
    );

    create table public.skills (
      id uuid primary key default gen_random_uuid(),
      name text unique not null
    );

    create table public.profile_skills (
      profile_id uuid not null references public.profiles(id) on delete cascade,
      skill_id uuid not null references public.skills(id) on delete cascade,
      primary key (profile_id, skill_id)
    );

    do $$
    declare t text;
    begin
      foreach t in array array[
        'experiences','educations','certifications','profile_skills',
        'projects','volunteer_experiences','awards'
      ] loop
        execute format('alter table public.%I enable row level security;', t);
        execute format($f$create policy "%1$s select own or recruiter" on public.%1$I
                           for select to authenticated
                           using (auth.uid() = profile_id or public.is_recruiter_of(profile_id));$f$, t);
        execute format($f$create policy "%1$s write own" on public.%1$I
                           for all to authenticated
                           using (auth.uid() = profile_id) with check (auth.uid() = profile_id);$f$, t);
      end loop;
    end $$;

    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    grant select, insert, update, delete on all tables in schema public to authenticated;
    grant select on public.job_feed to authenticated;
  `);

  await db.exec(migration0082);
  await db.exec(migration0087);
  await db.exec(migration0093);

  await db.query(
    `insert into public.profiles (id, full_name, role, suspended_at) values
      ($1, 'Seeker One', 'job_seeker', null),
      ($2, 'Recruiter One', 'employer', null),
      ($3, 'Stranger User', 'job_seeker', null),
      ($4, 'Suspended Seeker', 'job_seeker', now())`,
    [seeker, recruiter, stranger, suspendedSeeker],
  );
  await db.query(
    `insert into public.companies (id, owner_id, name, blocked_at) values
      ($1, $3, 'Good Co', null),
      ($2, $3, 'Blocked Co', now())`,
    [goodCo, blockedCo, recruiter],
  );
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec(`
    delete from public.applications;
    delete from public.dismissed_jobs;
    delete from public.jobs;
    delete from public.experiences;
    delete from public.educations;
    delete from public.certifications;
    delete from public.projects;
    delete from public.volunteer_experiences;
    delete from public.awards;
    delete from public.profile_skills;
    delete from public.skills;
    update public.profiles set
      headline = null,
      desired_positions = null,
      desired_region = null,
      desired_district = null,
      city = null,
      experience_level = null,
      phone = null,
      desired_pay_min = null,
      desired_pay_currency = 'UZS',
      languages = '{}'::jsonb,
      summary = null,
      summary_ai_generated = false,
      onboarding_complete = false;
  `);
});

describe("migration 0093: profile, résumé RPC, CV RLS & matching", () => {
  it("runs get_applicant_resume(uuid) cleanly with educations.is_current and enforces recruiter authorization", async () => {
    const jobRes = await db.query<{ id: string }>(
      `insert into public.jobs (company_id, posted_by, title, status)
       values ($1, $2, 'Sotuvchi', 'open') returning id`,
      [goodCo, recruiter],
    );
    await db.query(
      `insert into public.applications (job_id, applicant_id) values ($1, $2)`,
      [jobRes.rows[0].id, seeker],
    );
    await db.query(
      `insert into public.educations (profile_id, school, degree, field, start_date, is_current)
       values ($1, 'TATU', 'Bachelor', 'CS', '2022-09-01', true)`,
      [seeker],
    );

    const unauthorized = await asAuth(stranger, (tx) =>
      tx.query<{ res: unknown }>(
        "select public.get_applicant_resume($1) as res",
        [seeker],
      ),
    );
    expect(unauthorized.rows[0].res).toBeNull();

    const authorized = await asAuth(recruiter, (tx) =>
      tx.query<{
        res: {
          educations: Array<{ school: string; is_current: boolean }>;
        };
      }>("select public.get_applicant_resume($1) as res", [seeker]),
    );
    expect(authorized.rows[0].res.educations).toEqual([
      expect.objectContaining({ school: "TATU", is_current: true }),
    ]);
  });

  it("locks projects, volunteer_experiences, and awards to owner-only SELECT (blocking recruiter bulk scrape)", async () => {
    const jobRes = await db.query<{ id: string }>(
      `insert into public.jobs (company_id, posted_by, title, status)
       values ($1, $2, 'Haydovchi', 'open') returning id`,
      [goodCo, recruiter],
    );
    await db.query(
      `insert into public.applications (job_id, applicant_id) values ($1, $2)`,
      [jobRes.rows[0].id, seeker],
    );
    await db.query(
      `insert into public.projects (profile_id, name) values ($1, 'Secret Project')`,
      [seeker],
    );
    await db.query(
      `insert into public.volunteer_experiences (profile_id, organization) values ($1, 'Red Crescent')`,
      [seeker],
    );
    await db.query(
      `insert into public.awards (profile_id, title) values ($1, 'Best Worker')`,
      [seeker],
    );

    const recruiterReads = await asAuth(recruiter, async (tx) => {
      const p = await tx.query("select * from public.projects");
      const v = await tx.query("select * from public.volunteer_experiences");
      const a = await tx.query("select * from public.awards");
      return { p: p.rows.length, v: v.rows.length, a: a.rows.length };
    });
    expect(recruiterReads).toEqual({ p: 0, v: 0, a: 0 });

    const ownerReads = await asAuth(seeker, async (tx) => {
      const p = await tx.query("select * from public.projects");
      const v = await tx.query("select * from public.volunteer_experiences");
      const a = await tx.query("select * from public.awards");
      return { p: p.rows.length, v: v.rows.length, a: a.rows.length };
    });
    expect(ownerReads).toEqual({ p: 1, v: 1, a: 1 });
  });

  it("atomically saves résumé, preserves mobile-only sub-table columns on update, and protects foreign rows", async () => {
    const eduRes = await db.query<{ id: string }>(
      `insert into public.educations (profile_id, school, grade, description)
       values ($1, 'Old College', '4.8 GPA', 'Honors') returning id`,
      [seeker],
    );
    const obsoleteEdu = await db.query<{ id: string }>(
      `insert into public.educations (profile_id, school)
       values ($1, 'Obsolete School') returning id`,
      [seeker],
    );
    const expRes = await db.query<{ id: string }>(
      `insert into public.experiences (profile_id, title, employment_type)
       values ($1, 'Junior Cashier', 'full_time') returning id`,
      [seeker],
    );
    const certRes = await db.query<{ id: string }>(
      `insert into public.certifications (profile_id, name, file_path)
       values ($1, 'Forklift Licence', '0041/forklift.pdf') returning id`,
      [seeker],
    );
    const strangerEdu = await db.query<{ id: string }>(
      `insert into public.educations (profile_id, school)
       values ($1, 'Stranger School') returning id`,
      [stranger],
    );

    const saved = await asAuth(seeker, (tx) =>
      tx.query<{ res: { ok?: boolean; conflict?: boolean } }>(
        `select public.save_my_resume($1::jsonb) as res`,
        [
          JSON.stringify({
            expect_fresh: false,
            positions: ["Kassir", "Sotuvchi", "Kassir", "Extra1", "Extra2"],
            full_name: "  Dilshod Karimov  ",
            desired_region: "Toshkent shahri",
            desired_district: "Sergeli",
            city: "Sergeli",
            experience_level: "1_3",
            phone: "+998901234567",
            desired_pay_min: 6500000,
            desired_pay_currency: "UZS",
            languages: { uz: "native", ru: "b1_b2" },
            summary: "Mas'uliyatli kassirman.",
            summary_ai_generated: false,
            educations: [
              {
                id: eduRes.rows[0].id,
                school: "Tashkent Finance Institute",
                degree: "Bachelor",
                field: "Accounting",
                start_date: "2020-01-01",
                end_date: null,
                is_current: true,
              },
              {
                id: strangerEdu.rows[0].id, // foreign UUID must not mutate stranger's row
                school: "New Night Course",
                degree: "Certificate",
                field: "Excel",
                start_date: "2024-01-01",
                end_date: "2024-06-01",
                is_current: false,
              },
            ],
            experiences: [
              {
                id: expRes.rows[0].id,
                title: "Senior Cashier",
                company_name: "Korzinka",
                description: "Handled POS",
                start_date: "2022-03-01",
                end_date: null,
                is_current: true,
              },
              {
                title: "Store Helper",
                company_name: "Havvo",
                description: null,
                start_date: "2021-01-01",
                end_date: "2022-01-01",
                is_current: false,
              },
            ],
            certifications: [
              {
                id: certRes.rows[0].id,
                name: "Updated Forklift Licence",
                issuer: "Safety Board",
                issued_date: "2023-01-01",
                expiry_date: "2028-01-01",
              },
            ],
          }),
        ],
      ),
    );

    expect(saved.rows[0].res).toEqual({ ok: true });

    const prof = await db.query<{
      full_name: string;
      headline: string;
      desired_positions: string[];
      desired_pay_min: string;
      onboarding_complete: boolean;
    }>(
      `select full_name, headline, desired_positions, desired_pay_min::text, onboarding_complete
       from public.profiles where id = $1`,
      [seeker],
    );
    expect(prof.rows[0]).toEqual({
      full_name: "Dilshod Karimov",
      headline: "Kassir",
      desired_positions: ["Kassir", "Sotuvchi", "Extra1"],
      desired_pay_min: "6500000",
      onboarding_complete: true,
    });

    const edus = await db.query<{
      id: string;
      school: string;
      grade: string | null;
      is_current: boolean;
      end_date: string | null;
    }>(
      `select id, school, grade, is_current, end_date::text
       from public.educations where profile_id = $1 order by school`,
      [seeker],
    );
    expect(edus.rows).toHaveLength(2);
    expect(
      edus.rows.find((e) => e.id === obsoleteEdu.rows[0].id),
    ).toBeUndefined();
    expect(edus.rows.find((e) => e.id === eduRes.rows[0].id)).toEqual({
      id: eduRes.rows[0].id,
      school: "Tashkent Finance Institute",
      grade: "4.8 GPA",
      is_current: true,
      end_date: null,
    });

    const strangerStillIntact = await db.query<{ school: string }>(
      `select school from public.educations where id = $1 and profile_id = $2`,
      [strangerEdu.rows[0].id, stranger],
    );
    expect(strangerStillIntact.rows[0]?.school).toBe("Stranger School");

    const expUpdated = await db.query<{
      title: string;
      employment_type: string | null;
    }>(`select title, employment_type from public.experiences where id = $1`, [
      expRes.rows[0].id,
    ]);
    expect(expUpdated.rows[0]).toEqual({
      title: "Senior Cashier",
      employment_type: "full_time",
    });

    const certUpdated = await db.query<{
      name: string;
      file_path: string | null;
    }>(`select name, file_path from public.certifications where id = $1`, [
      certRes.rows[0].id,
    ]);
    expect(certUpdated.rows[0]).toEqual({
      name: "Updated Forklift Licence",
      file_path: "0041/forklift.pdf",
    });
  });

  it("detects conflicts even with 0 experiences and rolls back everything on invalid input", async () => {
    await db.query(
      `update public.profiles
       set experience_level = 'none', summary = 'Existing summary'
       where id = $1`,
      [seeker],
    );
    await db.query(
      `insert into public.educations (profile_id, school) values ($1, 'Keep Me Technical School')`,
      [seeker],
    );

    const conflictRes = await asAuth(seeker, (tx) =>
      tx.query<{ res: { conflict?: boolean } }>(
        `select public.save_my_resume($1::jsonb) as res`,
        [
          JSON.stringify({
            expect_fresh: true,
            positions: ["Haydovchi"],
            full_name: "Overwrite Attempt",
            experience_level: "1_3",
            educations: [],
          }),
        ],
      ),
    );
    expect(conflictRes.rows[0].res).toEqual({ conflict: true });

    // Existing summary and education must remain untouched.
    const untouched = await db.query<{ summary: string }>(
      `select summary from public.profiles where id = $1`,
      [seeker],
    );
    expect(untouched.rows[0].summary).toBe("Existing summary");

    // Invalid experience_level with expect_fresh=false must roll back the entire transaction.
    await expect(
      asAuth(seeker, (tx) =>
        tx.query(`select public.save_my_resume($1::jsonb)`, [
          JSON.stringify({
            expect_fresh: false,
            positions: ["Haydovchi"],
            full_name: "Should Roll Back",
            experience_level: "entry", // invalid value
            educations: [],
          }),
        ]),
      ),
    ).rejects.toThrow(/Invalid experience_level/);

    const eduAfterFailedSave = await db.query<{ school: string }>(
      `select school from public.educations where profile_id = $1`,
      [seeker],
    );
    expect(eduAfterFailedSave.rows.map((r) => r.school)).toEqual([
      "Keep Me Technical School",
    ]);
  });

  it("excludes dismissed jobs from recommended_jobs() and filters suspended/blocked rows in recommended_candidates()", async () => {
    await db.query(
      `update public.profiles
       set headline = '100% Sotuvchi', desired_positions = array['100% Sotuvchi'], city = 'Toshkent'
       where id = $1`,
      [seeker],
    );
    await db.query(
      `update public.profiles
       set headline = 'Kassir', desired_positions = array['Kassir'], city = 'Toshkent'
       where id = $1`,
      [suspendedSeeker],
    );

    const literalJob = await db.query<{ id: string }>(
      `insert into public.jobs (company_id, posted_by, title, status)
       values ($1, $2, 'Senior 100% Sotuvchi kerak', 'open') returning id`,
      [goodCo, recruiter],
    );
    const wildcardDecoy = await db.query<{ id: string }>(
      `insert into public.jobs (company_id, posted_by, title, status)
       values ($1, $2, 'Senior 100X Sotuvchi kerak', 'open') returning id`,
      [goodCo, recruiter],
    );

    // Before dismissing: literalJob matches, wildcardDecoy ('100X') does NOT match '100%'.
    const recsBefore = await asAuth(seeker, (tx) =>
      tx.query<{ id: string }>("select id from public.recommended_jobs()"),
    );
    expect(recsBefore.rows.map((r) => r.id)).toEqual([literalJob.rows[0].id]);
    expect(recsBefore.rows.map((r) => r.id)).not.toContain(
      wildcardDecoy.rows[0].id,
    );

    // Dismissing literalJob removes it from recommended_jobs().
    await db.query(
      `insert into public.dismissed_jobs (profile_id, job_id) values ($1, $2)`,
      [seeker, literalJob.rows[0].id],
    );
    const recsAfter = await asAuth(seeker, (tx) =>
      tx.query<{ id: string }>("select id from public.recommended_jobs()"),
    );
    expect(recsAfter.rows).toHaveLength(0);

    // recommended_candidates: excludes suspendedSeeker and returns 0 rows on blocked job/company.
    const kassirJob = await db.query<{ id: string }>(
      `insert into public.jobs (company_id, posted_by, title, city, status)
       values ($1, $2, 'Kassir', 'Toshkent', 'open') returning id`,
      [goodCo, recruiter],
    );
    const cands = await asAuth(recruiter, (tx) =>
      tx.query<{ id: string }>(
        "select id from public.recommended_candidates($1)",
        [kassirJob.rows[0].id],
      ),
    );
    expect(cands.rows.map((r) => r.id)).toContain(seeker);
    expect(cands.rows.map((r) => r.id)).not.toContain(suspendedSeeker);

    const blockedCoJob = await db.query<{ id: string }>(
      `insert into public.jobs (company_id, posted_by, title, city, status)
       values ($1, $2, 'Kassir', 'Toshkent', 'open') returning id`,
      [blockedCo, recruiter],
    );
    const blockedCands = await asAuth(recruiter, (tx) =>
      tx.query<{ id: string }>(
        "select id from public.recommended_candidates($1)",
        [blockedCoJob.rows[0].id],
      ),
    );
    expect(blockedCands.rows).toHaveLength(0);
  });
});
