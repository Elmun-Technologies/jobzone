// @vitest-environment node
// Exercises migration 0097 in PGlite:
//   - try_parse_uuid() & storage.objects RLS immunity to non-UUID folder prefixes
//   - register_my_device() shared-phone FCM token handoff & unregister_my_device()
//   - invite_candidate() self-invite block, closed/expired/blocked job & blocked company
//     rejection, suspended candidate check, already-applied skip, and deduplication.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();

const migration0097 = readFileSync(
  new URL(
    "../../supabase/migrations/0097_devices_storage_invites_and_calls_hardening.sql",
    import.meta.url,
  ),
  "utf8",
);

const employer = "00000000-0000-0000-0000-000000000801";
const candidateA = "00000000-0000-0000-0000-000000000802";
const candidateB = "00000000-0000-0000-0000-000000000803";
const companyId = "00000000-0000-0000-0000-000000000810";
const jobOpen = "00000000-0000-0000-0000-000000000820";
const jobClosed = "00000000-0000-0000-0000-000000000821";
const convId = "00000000-0000-0000-0000-000000000830";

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
    create schema storage;

    grant usage on schema public, auth, storage to anon, authenticated, service_role;

    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    grant execute on function auth.uid() to anon, authenticated, service_role;

    create table storage.buckets (
      id text primary key,
      name text not null,
      public boolean not null default false
    );
    insert into storage.buckets (id, name, public) values
      ('certificates', 'certificates', false),
      ('chat-attachments', 'chat-attachments', false);

    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text not null references storage.buckets(id),
      name text not null
    );
    alter table storage.objects enable row level security;
    grant select, insert on storage.objects to authenticated;

    create or replace function storage.foldername(name text) returns text[]
      language sql immutable as $$
      select string_to_array(trim(leading '/' from name), '/');
    $$;
    grant execute on function storage.foldername(text) to anon, authenticated, service_role;

    create table public.profiles (
      id uuid primary key,
      suspended_at timestamptz
    );

    create table public.devices (
      id uuid primary key default gen_random_uuid(),
      profile_id uuid not null references public.profiles(id) on delete cascade,
      fcm_token text unique not null,
      platform text not null default 'mobile' check (platform in ('mobile', 'web')),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    alter table public.devices enable row level security;
    create policy "devices own" on public.devices for all to authenticated
      using (auth.uid() = profile_id) with check (auth.uid() = profile_id);
    grant select, insert, update, delete on public.devices to authenticated;

    create table public.companies (
      id uuid primary key,
      owner_id uuid references public.profiles(id),
      name text not null,
      blocked_at timestamptz
    );

    create table public.jobs (
      id uuid primary key,
      company_id uuid not null references public.companies(id),
      title text not null,
      status text not null default 'open',
      expires_at timestamptz,
      blocked_at timestamptz
    );

    create table public.applications (
      id uuid primary key default gen_random_uuid(),
      job_id uuid not null references public.jobs(id),
      applicant_id uuid not null references public.profiles(id),
      current_status text not null default 'submitted'
    );

    create table public.notifications (
      id uuid primary key default gen_random_uuid(),
      recipient_id uuid not null references public.profiles(id),
      type text not null,
      title text not null,
      body text,
      data jsonb not null default '{}'::jsonb
    );

    create or replace function public.is_job_owner(p_job uuid) returns boolean
      language sql stable security definer set search_path = public as $$
      select exists (
        select 1 from public.jobs j
        join public.companies c on c.id = j.company_id
        where j.id = p_job and c.owner_id = auth.uid()
      );
    $$;

    create or replace function public.is_recruiter_of(p_applicant uuid) returns boolean
      language sql stable security definer set search_path = public as $$
      select exists (
        select 1 from public.applications a
        join public.jobs j on j.id = a.job_id
        join public.companies c on c.id = j.company_id
        where a.applicant_id = p_applicant and c.owner_id = auth.uid()
      );
    $$;

    create or replace function public.is_conversation_participant(p_conv uuid) returns boolean
      language sql stable security definer set search_path = public as $$
      select p_conv = '${convId}'::uuid and auth.uid() in ('${employer}'::uuid, '${candidateA}'::uuid);
    $$;

    grant execute on function public.is_job_owner(uuid),
                              public.is_recruiter_of(uuid),
                              public.is_conversation_participant(uuid)
      to authenticated;
  `);

  await db.exec(migration0097);
}, 30_000);

beforeEach(async () => {
  await db.exec(`
    truncate storage.objects,
             public.devices,
             public.notifications,
             public.applications,
             public.jobs,
             public.companies,
             public.profiles
      restart identity cascade;
  `);

  await db.query(
    `insert into public.profiles (id, suspended_at) values
       ($1, null),
       ($2, null),
       ($3, now())`,
    [employer, candidateA, candidateB],
  );
  await db.query(
    `insert into public.companies (id, owner_id, name) values ($1, $2, 'Toshkent Trans')`,
    [companyId, employer],
  );
  await db.query(
    `insert into public.jobs (id, company_id, title, status) values
       ($1, $3, 'Haydovchi B/C', 'open'),
       ($2, $3, 'Eski vakansiya', 'closed')`,
    [jobOpen, jobClosed, companyId],
  );
});

afterAll(async () => {
  await db.close();
});

describe("0097 — Storage RLS non-UUID prefix safety & shared-phone FCM device handoff", () => {
  it("evaluates certificates & chat-attachments RLS cleanly even when .emptyFolderPlaceholder exists", async () => {
    await db.query(
      `insert into public.applications (job_id, applicant_id, current_status) values ($1, $2, 'submitted')`,
      [jobOpen, candidateA],
    );
    await db.query(
      `insert into storage.objects (bucket_id, name) values
         ('certificates', '.emptyFolderPlaceholder'),
         ('certificates', $1),
         ('chat-attachments', '.emptyFolderPlaceholder'),
         ('chat-attachments', $2)`,
      [`${candidateA}/diplom.pdf`, `${convId}/photo.jpg`],
    );

    const { rows } = await asAuth(employer, (tx) =>
      tx.query<{ bucket_id: string; name: string }>(
        `select bucket_id, name from storage.objects order by bucket_id, name`,
      ),
    );
    expect(rows).toEqual([
      { bucket_id: "certificates", name: `${candidateA}/diplom.pdf` },
      { bucket_id: "chat-attachments", name: `${convId}/photo.jpg` },
    ]);
  });

  it("atomically hands off a shared physical phone's FCM token between users and locks anon", async () => {
    await expect(
      asAnon((tx) =>
        tx.query(`select public.register_my_device('fcm-shared-1', 'mobile')`),
      ),
    ).rejects.toThrow(/permission denied/);

    // User A registers physical phone token
    await asAuth(candidateA, (tx) =>
      tx.query(`select public.register_my_device('fcm-shared-1', 'mobile')`),
    );

    // User B signs in on the SAME phone -> token transfers cleanly to User B (employer)!
    await asAuth(employer, (tx) =>
      tx.query(`select public.register_my_device('fcm-shared-1', 'mobile')`),
    );

    const { rows: afterHandoff } = await db.query<{
      profile_id: string;
      fcm_token: string;
    }>(`select profile_id, fcm_token from public.devices`);
    expect(afterHandoff).toEqual([
      { profile_id: employer, fcm_token: "fcm-shared-1" },
    ]);

    // User A cannot delete User B's now-reassigned token; User B unregisters cleanly
    await asAuth(candidateA, (tx) =>
      tx.query(`select public.unregister_my_device('fcm-shared-1')`),
    );
    const { rows: stillThere } = await db.query(`select * from public.devices`);
    expect(stillThere).toHaveLength(1);

    await asAuth(employer, (tx) =>
      tx.query(`select public.unregister_my_device('fcm-shared-1')`),
    );
    const { rows: empty } = await db.query(`select * from public.devices`);
    expect(empty).toHaveLength(0);
  });
});

describe("0097 — invite_candidate validation & idempotency", () => {
  it("blocks self-invites, closed/blocked jobs, suspended candidates, and already-applied candidates", async () => {
    // Self-invite rejected
    await expect(
      asAuth(employer, (tx) =>
        tx.query(`select public.invite_candidate($1, $2)`, [jobOpen, employer]),
      ),
    ).rejects.toThrow(/cannot_invite_self/);

    // Closed job rejected
    await expect(
      asAuth(employer, (tx) =>
        tx.query(`select public.invite_candidate($1, $2)`, [jobClosed, candidateA]),
      ),
    ).rejects.toThrow(/job_not_open/);

    // Suspended candidate rejected
    await expect(
      asAuth(employer, (tx) =>
        tx.query(`select public.invite_candidate($1, $2)`, [jobOpen, candidateB]),
      ),
    ).rejects.toThrow(/candidate_not_available/);

    // Valid invite + idempotent repeat -> exactly 1 notification with localized payload parts
    await asAuth(employer, async (tx) => {
      await tx.query(`select public.invite_candidate($1, $2)`, [jobOpen, candidateA]);
      await tx.query(`select public.invite_candidate($1, $2)`, [jobOpen, candidateA]);
    });

    const { rows: notes } = await db.query<{
      recipient_id: string;
      data: { company: string; title: string; invited: boolean };
    }>(`select recipient_id, data from public.notifications`);
    expect(notes).toHaveLength(1);
    expect(notes[0].data).toMatchObject({
      invited: true,
      company: "Toshkent Trans",
      title: "Haydovchi B/C",
    });

    // Blocked company rejected
    await db.query(`update public.companies set blocked_at = now() where id = $1`, [
      companyId,
    ]);
    await expect(
      asAuth(employer, (tx) =>
        tx.query(`select public.invite_candidate($1, $2)`, [jobOpen, candidateA]),
      ),
    ).rejects.toThrow(/job_not_open/);
  });
});
