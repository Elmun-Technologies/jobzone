// @vitest-environment node
// Exercises migration 0098 in PGlite:
//   - normalize_phone_digits() Uzbek local/E.164 canonicalization
//   - guard_profile_verification() anti-spoofing (changing verified phone
//     without OTP clears phone_verified_at; reformatting preserves it)
//   - sync_auth_user_changes() AFTER UPDATE on auth.users (OTP confirmation
//     stamps profiles.phone_verified_at; email_change mirrors profiles.email)
//   - mark_alert_notifications_emailed() & admin_broadcast() hardening
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();

const migration0098 = readFileSync(
  new URL(
    "../../supabase/migrations/0098_auth_sync_phone_spoof_and_email_hardening.sql",
    import.meta.url,
  ),
  "utf8",
);

const userA = "00000000-0000-0000-0000-000000000901";
const userB = "00000000-0000-0000-0000-000000000902";
const adminId = "00000000-0000-0000-0000-000000000999";

async function asAuth<T>(
  userId: string,
  run: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
  opts?: { isAdmin?: boolean },
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    const claims = JSON.stringify({
      sub: userId,
      role: "authenticated",
      app_metadata: opts?.isAdmin ? { role: "admin" } : {},
    });
    await tx.query(
      "select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)",
      [userId, claims],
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
      "select set_config('request.jwt.claim.role', 'anon', true), set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true)",
    );
    return run(tx);
  });
}

async function asServiceRole<T>(
  run: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role service_role");
    await tx.query(
      "select set_config('request.jwt.claim.role', 'service_role', true)",
    );
    return run(tx);
  });
}

beforeAll(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;

    grant usage on schema public, auth to anon, authenticated, service_role;

    create table auth.users (
      id uuid primary key,
      email text,
      phone text,
      phone_confirmed_at timestamptz,
      email_confirmed_at timestamptz
    );

    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    create or replace function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
    $$;
    grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;

    create or replace function public.is_admin() returns boolean language sql stable as $$
      select coalesce(auth.jwt()->'app_metadata'->>'role', '') = 'admin';
    $$;
    grant execute on function public.is_admin() to anon, authenticated, service_role;

    create or replace function public.admin_audit(
      p_action text, p_target_type text, p_target_id text, p_meta jsonb default '{}'::jsonb
    ) returns void language plpgsql security definer as $$
    begin
      null;
    end;
    $$;

    create or replace function public.dispatch_lifecycle_email()
    returns trigger language plpgsql security definer as $$
    begin
      return new;
    end;
    $$;

    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      email text,
      phone text,
      role text not null default 'job_seeker',
      city text,
      suspended_at timestamptz,
      phone_verified_at timestamptz,
      worker_verified_at timestamptz,
      worker_verified_by uuid,
      worker_verification_method text
    );
    alter table public.profiles enable row level security;
    create policy "profiles own select" on public.profiles for select to authenticated
      using (auth.uid() = id);
    create policy "profiles own update" on public.profiles for update to authenticated
      using (auth.uid() = id) with check (auth.uid() = id);
    grant select, update on public.profiles to authenticated;

    create or replace function public.guard_profile_verification()
    returns trigger language plpgsql as $$
    begin
      return new;
    end;
    $$;
    create trigger trg_guard_profile_verification
      before insert or update on public.profiles
      for each row execute function public.guard_profile_verification();

    create table public.notifications (
      id uuid primary key default gen_random_uuid(),
      recipient_id uuid not null references public.profiles(id) on delete cascade,
      type text not null,
      title text not null,
      body text,
      data jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );
    alter table public.notifications enable row level security;
    grant select, insert, update on public.notifications to service_role;
  `);

  await db.exec(migration0098);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec("truncate public.notifications, public.profiles, auth.users cascade");
  await db.query(
    `insert into auth.users (id, email, phone, phone_confirmed_at) values
       ($1, 'seeker@yollla.uz', '998901234567', null),
       ($2, 'verified@yollla.uz', '998901112233', now()),
       ($3, 'admin@yollla.uz', null, null)`,
    [userA, userB, adminId],
  );
  await db.exec(`select set_config('app.granting_verification', '1', false)`);
  await db.query(
    `insert into public.profiles (id, email, phone, role, city, phone_verified_at) values
       ($1, 'seeker@yollla.uz', '+998901234567', 'job_seeker', 'Toshkent shahri', null),
       ($2, 'verified@yollla.uz', '+998901112233', 'job_seeker', 'Samarqand viloyati', now()),
       ($3, 'admin@yollla.uz', null, 'employer', 'Toshkent shahri', null)`,
    [userA, userB, adminId],
  );
  await db.exec(`select set_config('app.granting_verification', '0', false)`);
});

describe("0098: normalize_phone_digits & verified-phone anti-spoofing", () => {
  it("canonicalizes Uzbek 9-digit, 8-prefixed, and +998 formats identically", async () => {
    const res = await db.query<{ a: string; b: string; c: string; d: string }>(
      `select
         public.normalize_phone_digits('+998 90 123-45-67') as a,
         public.normalize_phone_digits('90 123 45 67') as b,
         public.normalize_phone_digits('8 (90) 123 45 67') as c,
         public.normalize_phone_digits('+7 999 123 45 67') as d`,
    );
    expect(res.rows[0]).toEqual({
      a: "998901234567",
      b: "998901234567",
      c: "998901234567",
      d: "79991234567",
    });
  });

  it("preserves phone_verified_at when reformatting the same verified phone number", async () => {
    await asAuth(userB, async (tx) => {
      await tx.query(
        `update public.profiles set phone = '90 111 22 33' where id = $1`,
        [userB],
      );
    });
    const check = await db.query<{ phone: string; verified: boolean }>(
      `select phone, (phone_verified_at is not null) as verified
         from public.profiles where id = $1`,
      [userB],
    );
    expect(check.rows[0]).toEqual({
      phone: "90 111 22 33",
      verified: true,
    });
  });

  it("clears phone_verified_at immediately when an unprivileged user swaps phone to another number", async () => {
    await asAuth(userB, async (tx) => {
      await tx.query(
        `update public.profiles set phone = '+998999999999' where id = $1`,
        [userB],
      );
    });
    const check = await db.query<{ phone: string; verified: boolean }>(
      `select phone, (phone_verified_at is not null) as verified
         from public.profiles where id = $1`,
      [userB],
    );
    expect(check.rows[0]).toEqual({
      phone: "+998999999999",
      verified: false,
    });
  });

  it("clears phone_verified_at when phone is cleared to NULL", async () => {
    await asAuth(userB, async (tx) => {
      await tx.query(
        `update public.profiles set phone = null where id = $1`,
        [userB],
      );
    });
    const check = await db.query<{ verified: boolean }>(
      `select (phone_verified_at is not null) as verified
         from public.profiles where id = $1`,
      [userB],
    );
    expect(check.rows[0]?.verified).toBe(false);
  });
});

describe("0098: sync_auth_user_changes trigger on auth.users", () => {
  it("stamps profiles.phone_verified_at and +E.164 phone when auth.users.phone_confirmed_at is set on OTP verify", async () => {
    await db.query(
      `update auth.users
          set phone = '998901234567',
              phone_confirmed_at = '2026-12-04T10:00:00Z'::timestamptz
        where id = $1`,
      [userA],
    );

    const row = await db.query<{ phone: string; verified: boolean }>(
      `select phone, (phone_verified_at is not null) as verified
         from public.profiles where id = $1`,
      [userA],
    );
    expect(row.rows[0]).toEqual({
      phone: "+998901234567",
      verified: true,
    });
  });

  it("mirrors confirmed auth.users.email changes into profiles.email without touching unrelated phone verification", async () => {
    await db.query(
      `update auth.users set email = 'new-address@yollla.uz' where id = $1`,
      [userB],
    );

    const row = await db.query<{ email: string; verified: boolean }>(
      `select email, (phone_verified_at is not null) as verified
         from public.profiles where id = $1`,
      [userB],
    );
    expect(row.rows[0]).toEqual({
      email: "new-address@yollla.uz",
      verified: true,
    });
  });
});

describe("0098: email & admin_broadcast RPC hardening", () => {
  it("restricts mark_alert_notifications_emailed to service_role and only mutates alert=true rows", async () => {
    const inserted = await db.query<{ id: string }>(
      `insert into public.notifications (recipient_id, type, title, data) values
         ($1, 'job_match', 'Alert Job', '{"alert": true}'::jsonb),
         ($1, 'system', 'System Notice', '{"broadcast": true}'::jsonb)
       returning id`,
      [userA],
    );
    const [alertId, sysId] = inserted.rows.map((r) => r.id);

    await expect(
      asAuth(userA, (tx) =>
        tx.query(`select public.mark_alert_notifications_emailed($1::uuid[])`, [
          [alertId, sysId],
        ]),
      ),
    ).rejects.toThrow(/permission denied/i);

    const countRes = await asServiceRole((tx) =>
      tx.query<{ n: number }>(
        `select public.mark_alert_notifications_emailed($1::uuid[]) as n`,
        [[alertId, sysId]],
      ),
    );
    expect(countRes.rows[0]?.n).toBe(1);

    const rows = await db.query<{ id: string; emailed: boolean | null }>(
      `select id, (data->>'emailed')::boolean as emailed
         from public.notifications order by created_at asc, id asc`,
    );
    const byId = new Map(rows.rows.map((r) => [r.id, r.emailed]));
    expect(byId.get(alertId)).toBe(true);
    expect(byId.get(sysId)).toBeNull();
  });

  it("blocks anon on admin_broadcast, enforces length caps, and allows multiple calls in one transaction", async () => {
    await expect(
      asAnon((tx) =>
        tx.query(`select public.admin_broadcast('Hi', 'Body', 'all', null, false)`),
      ),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      asAuth(
        adminId,
        (tx) =>
          tx.query(
            `select public.admin_broadcast($1, 'Body', 'all', null, false)`,
            ["X".repeat(201)],
          ),
        { isAdmin: true },
      ),
    ).rejects.toThrow(/title too long/i);

    const counts = await asAuth(
      adminId,
      async (tx) => {
        const first = await tx.query<{ n: number }>(
          `select public.admin_broadcast('Toshkent yangiligi', 'Matn 1', 'seekers', 'Toshkent shahri', false) as n`,
        );
        const second = await tx.query<{ n: number }>(
          `select public.admin_broadcast('Umumiy e''lon', 'Matn 2', 'all', null, true) as n`,
        );
        return [first.rows[0]?.n, second.rows[0]?.n];
      },
      { isAdmin: true },
    );
    expect(counts).toEqual([1, 3]);
  });
});
