// @vitest-environment node
// Exercise the actual migration and history sync with a small Postgres schema.
// Full Supabase policies/notifications and true concurrent sessions need staging.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();
const sql = readFileSync(
  new URL(
    "../../supabase/migrations/0089_withdrawal_status_integrity.sql",
    import.meta.url,
  ),
  "utf8",
);
const app = "00000000-0000-0000-0000-000000000001";
const applicant = "00000000-0000-0000-0000-000000000002";
const employer = "00000000-0000-0000-0000-000000000003";
const outsider = "00000000-0000-0000-0000-000000000004";

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.applications (
      id uuid primary key, applicant_id uuid not null, owner_id uuid not null,
      current_status text not null default 'submitted'
    );
    create table public.application_status_history (
      application_id uuid not null references public.applications,
      status text not null, changed_by uuid
    );
    alter table public.applications enable row level security;
    alter table public.application_status_history enable row level security;
    create policy application_read on public.applications for select to authenticated
      using (auth.uid() in (applicant_id, owner_id));
    create policy application_update on public.applications for update to authenticated
      using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
    create policy history_insert on public.application_status_history for insert to authenticated
      with check (exists (select 1 from public.applications a
        where a.id = application_id and a.owner_id = auth.uid()));
    grant usage on schema public, auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    grant select, update on public.applications to authenticated;
    grant insert on public.application_status_history to anon, authenticated;
    create function public.sync_application_status() returns trigger
      language plpgsql security definer set search_path = public as $$
    begin
      update public.applications set current_status = new.status where id = new.application_id;
      return new;
    end $$;
    create trigger trg_sync_application_status after insert on public.application_status_history
      for each row execute function public.sync_application_status();
  `);
  await db.exec(sql);
});
beforeEach(async () => {
  await db.exec(`reset role; truncate public.application_status_history, public.applications;
    insert into public.applications (id, applicant_id, owner_id) values ('${app}', '${applicant}', '${employer}');`);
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
async function withdraw(user = applicant) {
  return asUser(user, () =>
    db.query("select public.withdraw_application($1)", [app]),
  );
}
async function employerStatus(status: string, user = employer) {
  return asUser(user, () =>
    db.query(
      "insert into public.application_status_history(application_id, status, changed_by) values ($1, $2, $3)",
      [app, status, user],
    ),
  );
}
async function state() {
  const a = await db.query<{ current_status: string }>(
    "select current_status from public.applications",
  );
  const h = await db.query<{ status: string }>(
    "select status from public.application_status_history",
  );
  return {
    status: a.rows[0].current_status,
    history: h.rows.map((r) => r.status),
  };
}

describe("withdrawal integrity", () => {
  it("withdraws once and is idempotent", async () => {
    await withdraw();
    await withdraw();
    expect(await state()).toEqual({
      status: "withdrawn",
      history: ["withdrawn"],
    });
  });
  it.each(["submitted", "viewed", "shortlisted", "interview", "offer"])(
    "allows withdrawal from %s",
    async (status) => {
      await db.query("update public.applications set current_status = $1", [
        status,
      ]);
      await withdraw();
      expect((await state()).status).toBe("withdrawn");
    },
  );
  it.each(["hired", "rejected"])(
    "does not overwrite final %s",
    async (status) => {
      await employerStatus(status);
      await expect(withdraw()).rejects.toThrow(
        "application_withdrawal_final_status",
      );
      expect(await state()).toEqual({ status, history: [status] });
    },
  );
  it("does not disclose or modify another applicant's row", async () => {
    await expect(withdraw(outsider)).rejects.toThrow("application not found");
    expect(await state()).toEqual({ status: "submitted", history: [] });
  });
  it("cannot undo withdrawal through a history insert or direct update", async () => {
    await withdraw();
    await expect(employerStatus("hired")).rejects.toThrow(
      "application_already_withdrawn",
    );
    await expect(
      asUser(employer, () =>
        db.query(
          "update public.applications set current_status = 'viewed' where id = $1",
          [app],
        ),
      ),
    ).rejects.toThrow("application_already_withdrawn");
    expect(await state()).toEqual({
      status: "withdrawn",
      history: ["withdrawn"],
    });
  });
  it("still permits normal employer status changes followed by withdrawal", async () => {
    await employerStatus("interview");
    await withdraw();
    expect(await state()).toEqual({
      status: "withdrawn",
      history: ["interview", "withdrawn"],
    });
  });
  it("does not disclose withdrawn status to an unauthorized history inserter", async () => {
    await withdraw();
    await db.exec("set role anon");
    try {
      await expect(
        db.query(
          "insert into public.application_status_history(application_id, status) values ($1, 'viewed')",
          [app],
        ),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await db.exec("reset role");
    }
    await expect(employerStatus("viewed", outsider)).rejects.toThrow(
      /row-level security/,
    );
    expect(await state()).toEqual({
      status: "withdrawn",
      history: ["withdrawn"],
    });
  });
});
