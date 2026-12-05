// @vitest-environment node
// Exercises migration 0090 together with the 0003/0005/0089 status triggers in
// PGlite so fast unit runs verify no self-notifications or duplicate spam fire.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();
const withdrawSql = readFileSync(
  new URL(
    "../../supabase/migrations/0089_withdrawal_status_integrity.sql",
    import.meta.url,
  ),
  "utf8",
);
const notifySql = readFileSync(
  new URL(
    "../../supabase/migrations/0090_application_status_notification_guard.sql",
    import.meta.url,
  ),
  "utf8",
);

const job = "00000000-0000-0000-0000-000000000001";
const applicant = "00000000-0000-0000-0000-000000000002";
const employer = "00000000-0000-0000-0000-000000000003";
const app = "00000000-0000-0000-0000-000000000004";

beforeAll(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.jobs (
      id uuid primary key,
      owner_id uuid not null,
      applicants_count int not null default 0
    );
    create table public.applications (
      id uuid primary key,
      job_id uuid not null references public.jobs,
      applicant_id uuid not null,
      current_status text not null default 'submitted',
      updated_at timestamptz not null default now()
    );
    create table public.application_status_history (
      id bigint generated always as identity primary key,
      application_id uuid not null references public.applications,
      status text not null,
      changed_by uuid
    );
    create table public.notifications (
      id bigint generated always as identity primary key,
      recipient_id uuid not null,
      type text not null,
      title text not null,
      body text,
      data jsonb not null default '{}'
    );

    alter table public.applications enable row level security;
    alter table public.application_status_history enable row level security;
    alter table public.notifications enable row level security;

    create policy application_read on public.applications for select to authenticated
      using (
        auth.uid() = applicant_id
        or exists (select 1 from public.jobs j where j.id = job_id and j.owner_id = auth.uid())
      );
    create policy application_insert on public.applications for insert to authenticated
      with check (auth.uid() = applicant_id);
    create policy application_update on public.applications for update to authenticated
      using (exists (select 1 from public.jobs j where j.id = job_id and j.owner_id = auth.uid()))
      with check (exists (select 1 from public.jobs j where j.id = job_id and j.owner_id = auth.uid()));
    create policy history_insert on public.application_status_history for insert to authenticated
      with check (exists (
        select 1 from public.applications a
        join public.jobs j on j.id = a.job_id
        where a.id = application_id and j.owner_id = auth.uid()
      ));

    grant usage on schema public, auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    grant select on public.jobs to authenticated;
    grant select, insert, update on public.applications to authenticated;
    grant insert on public.application_status_history to authenticated;
    grant usage, select on all sequences in schema public to authenticated;

    create function public.on_application_insert()
    returns trigger language plpgsql security definer set search_path = public as $$
    begin
      update public.jobs set applicants_count = applicants_count + 1 where id = new.job_id;
      insert into public.application_status_history (application_id, status, changed_by)
      values (new.id, new.current_status, new.applicant_id);
      return new;
    end;
    $$;
    create trigger trg_application_insert after insert on public.applications
      for each row execute function public.on_application_insert();

    create function public.sync_application_status()
    returns trigger language plpgsql security definer set search_path = public as $$
    begin
      update public.applications
        set current_status = new.status, updated_at = now()
        where id = new.application_id;
      return new;
    end;
    $$;
    create trigger trg_sync_application_status after insert on public.application_status_history
      for each row execute function public.sync_application_status();
  `);
  await db.exec(withdrawSql);
  await db.exec(notifySql);
});

beforeEach(async () => {
  await db.exec(`
    reset role;
    truncate public.notifications, public.application_status_history, public.applications, public.jobs restart identity;
    insert into public.jobs (id, owner_id) values ('${job}', '${employer}');
  `);
});

afterAll(async () => db.close());

async function asUser<T>(user: string, run: () => Promise<T>): Promise<T> {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
    user,
  ]);
  await db.exec("set role authenticated");
  try {
    return await run();
  } finally {
    await db.exec("reset role");
  }
}

async function notificationStatuses(): Promise<string[]> {
  const { rows } = await db.query<{ status: string }>(
    "select data ->> 'status' as status from public.notifications where recipient_id = $1 order by id",
    [applicant],
  );
  return rows.map((row) => row.status);
}

describe("application status notification trigger (0090)", () => {
  it("does not self-notify when the applicant submits or withdraws their own application", async () => {
    await asUser(applicant, () =>
      db.query(
        "insert into public.applications (id, job_id, applicant_id) values ($1, $2, $3)",
        [app, job, applicant],
      ),
    );
    expect(await notificationStatuses()).toEqual([]);

    await asUser(applicant, () =>
      db.query("select public.withdraw_application($1)", [app]),
    );
    expect(await notificationStatuses()).toEqual([]);
  });

  it("notifies on genuine employer status changes and suppresses duplicate same-status writes", async () => {
    await asUser(applicant, () =>
      db.query(
        "insert into public.applications (id, job_id, applicant_id) values ($1, $2, $3)",
        [app, job, applicant],
      ),
    );

    await asUser(employer, () =>
      db.query(
        "insert into public.application_status_history (application_id, status, changed_by) values ($1, 'shortlisted', $2)",
        [app, employer],
      ),
    );
    // Repeating the current status (e.g. double-submit or retry) must not re-notify.
    await asUser(employer, () =>
      db.query(
        "insert into public.application_status_history (application_id, status, changed_by) values ($1, 'shortlisted', $2)",
        [app, employer],
      ),
    );
    // Direct employer PostgREST writes with changed_by omitted still notify,
    // and moving back to 'submitted' from a later stage also notifies.
    await asUser(employer, () =>
      db.query(
        "insert into public.application_status_history (application_id, status, changed_by) values ($1, 'interview', null)",
        [app],
      ),
    );
    await asUser(employer, () =>
      db.query(
        "insert into public.application_status_history (application_id, status, changed_by) values ($1, 'submitted', $2)",
        [app, employer],
      ),
    );

    expect(await notificationStatuses()).toEqual([
      "shortlisted",
      "interview",
      "submitted",
    ]);
  });
});
