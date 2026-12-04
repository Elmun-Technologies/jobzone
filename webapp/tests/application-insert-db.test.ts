// @vitest-environment node
// Runs the real migration in PostgreSQL (PGlite) with a minimal schema and
// the application's existing insert policy; not a substitute for Supabase E2E.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();
const migration = readFileSync(
  new URL(
    "../../supabase/migrations/0088_application_insert_validation.sql",
    import.meta.url,
  ),
  "utf8",
);
const job = "00000000-0000-0000-0000-000000000001";
const company = "00000000-0000-0000-0000-000000000002";
const user = "00000000-0000-0000-0000-000000000003";
const other = "00000000-0000-0000-0000-000000000004";
const resume = "00000000-0000-0000-0000-000000000005";

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.companies (id uuid primary key, blocked_at timestamptz);
    create table public.jobs (
      id uuid primary key, company_id uuid references public.companies,
      status text not null default 'open', blocked_at timestamptz, expires_at timestamptz,
      require_cover_letter boolean not null default false,
      screening_questions jsonb not null default '[]'
    );
    create table public.resumes (id uuid primary key, profile_id uuid not null);
    create table public.applications (
      job_id uuid not null references public.jobs, applicant_id uuid not null,
      resume_id uuid references public.resumes, cover_letter text,
      answers jsonb not null default '{}', unique(job_id, applicant_id)
    );
    alter table public.applications enable row level security;
    create policy "applications insert by applicant" on public.applications
      for insert to authenticated with check (auth.uid() = applicant_id);
    grant usage on schema public, auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    grant insert on public.applications to anon, authenticated;
  `);
  await db.exec(migration);
});
beforeEach(async () => {
  await db.exec(`reset role; truncate public.applications, public.resumes, public.jobs, public.companies;
    insert into public.companies (id) values ('${company}');
    insert into public.jobs (id, company_id) values ('${job}', '${company}');
    insert into public.resumes (id, profile_id) values ('${resume}', '${user}');
    select set_config('request.jwt.claim.sub', '${user}', false);`);
});
afterAll(async () => db.close());

async function insert({
  applicant = user,
  letter = null,
  answers = {},
  resumeId = null,
}: {
  applicant?: string;
  letter?: string | null;
  answers?: unknown;
  resumeId?: string | null;
} = {}) {
  await db.exec("set role authenticated");
  try {
    return await db.query(
      "insert into public.applications(job_id, applicant_id, cover_letter, answers, resume_id) values ($1, $2, $3, $4::jsonb, $5)",
      [job, applicant, letter, JSON.stringify(answers), resumeId],
    );
  } finally {
    await db.exec("reset role");
  }
}

describe("application insert database guard", () => {
  it("allows a basic application and preserves the existing applicant RLS", async () => {
    await db.exec("set role anon");
    try {
      await expect(
        db.query(
          "insert into public.applications(job_id, applicant_id) values ($1, $2)",
          [job, user],
        ),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await db.exec("reset role");
    }
    await expect(insert({ applicant: other })).rejects.toThrow(
      /row-level security/,
    );
    await expect(insert({ resumeId: resume })).resolves.toBeDefined();
    await expect(insert()).rejects.toMatchObject({ code: "23505" });
  });
  it.each([
    "status = 'closed'",
    "blocked_at = now()",
    "expires_at = now() - interval '1 second'",
  ])("rejects a vacancy when %s", async (update) => {
    await db.exec(`update public.jobs set ${update}`);
    await expect(insert()).rejects.toThrow("application_job_unavailable");
  });
  it("rejects a blocked company and an unavailable job", async () => {
    await db.exec("update public.companies set blocked_at = now()");
    await expect(insert()).rejects.toThrow("application_job_unavailable");
    await db.exec("delete from public.jobs");
    await expect(insert()).rejects.toThrow("application_job_unavailable");
  });
  it("only attaches the applicant's own resume", async () => {
    await db.exec(`update public.resumes set profile_id = '${other}'`);
    await expect(insert({ resumeId: resume })).rejects.toThrow(
      "application_invalid_resume",
    );
  });
  it("enforces cover letter and required answers for web and mobile formats", async () => {
    await db.exec(`update public.jobs set require_cover_letter = true, screening_questions =
      '[{"id":"q1","type":"yesno","required":true}, {"id":"q2","type":"multiple_choice","required":true,"options":["A","B"]}]'`);
    await expect(
      insert({ letter: " \n", answers: { q1: true, q2: "A" } }),
    ).rejects.toThrow("application_requirements_changed");
    await expect(
      insert({ letter: "hi", answers: { q1: false, q2: "C" } }),
    ).rejects.toThrow("application_requirements_changed");
    await expect(
      insert({ letter: "hi", answers: { q1: "maybe", q2: "A" } }),
    ).rejects.toThrow("application_requirements_changed");
    await expect(
      insert({ letter: "hi", answers: { q1: "no", q2: "A" } }),
    ).resolves.toBeDefined();
    await db.exec("delete from public.applications");
    await expect(
      insert({ letter: "hi", answers: { q1: false, q2: "B" } }),
    ).resolves.toBeDefined();
  });
  it("fails closed for malformed requirements and non-object answers", async () => {
    await expect(insert({ answers: [] })).rejects.toThrow(
      "application_requirements_changed",
    );
    await db.exec(
      `update public.jobs set screening_questions = '[{"required":true}]'`,
    );
    await expect(insert()).rejects.toThrow("application_requirements_changed");
    await db.exec(`update public.jobs set screening_questions = '{}'`);
    await expect(insert()).rejects.toThrow("application_requirements_changed");
  });
});
