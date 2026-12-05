// @vitest-environment node
// Exercises migration 0096 in PGlite:
//   - handle_new_user() role clamping, locale default ('uz'), and phone_confirmed_at sync
//   - confirm_phone() auth check, phone confirmation gate, and normalized +phone sync
//   - trg_close_orphaned_company_jobs closing open/paused/scheduled vacancies on account deletion
//   - log_account_deletion service_role-only lock and length bounds
//   - start_telegram_link() 122-bit token rotation + complete_telegram_link() atomic re-link
//   - telegram_channels_catchall_unique_idx deduplication + partial unique index
//   - telegram_channel_dispatch() skipping blocked jobs and blocked companies
//   - admin_upsert_category unified 7-arg signature, slug regex, HTTPS banner check,
//     cross-category retired-slug collision prevention, and rename-back history cleanup
//   - admin_set_profile_admin / admin_set_profile_suspended self-modification guards,
//     moderation not-found checks, admin_broadcast re-entrancy & bounds, send_sms_telegram,
//     and PUBLIC/anon execute revocations.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();

const migration0096 = readFileSync(
  new URL(
    "../../supabase/migrations/0096_auth_telegram_ai_and_admin_hardening.sql",
    import.meta.url,
  ),
  "utf8",
);

const adminId = "00000000-0000-0000-0000-000000000901";
const seekerA = "00000000-0000-0000-0000-000000000902";
const seekerB = "00000000-0000-0000-0000-000000000903";
const employerId = "00000000-0000-0000-0000-000000000904";
const companyId = "00000000-0000-0000-0000-000000000910";
const catA = "00000000-0000-0000-0000-000000000920";
const catB = "00000000-0000-0000-0000-000000000921";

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

async function asService<T>(
  run: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role service_role");
    await tx.query(
      "select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.jwt.claim.sub', '', true)",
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
    create schema extensions;
    create schema net;
    create schema private;

    grant usage on schema public, auth, extensions, net to anon, authenticated, service_role;

    create table auth.users (
      id uuid primary key,
      email text,
      phone text,
      phone_confirmed_at timestamptz,
      raw_user_meta_data jsonb not null default '{}'::jsonb
    );

    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    grant execute on function auth.uid() to anon, authenticated, service_role;

    create table private.app_secrets (
      name text primary key,
      value text not null
    );

    create table public.http_calls (
      id bigserial primary key,
      url text not null,
      headers jsonb,
      body jsonb
    );

    create or replace function net.http_post(
      url text,
      body jsonb default '{}'::jsonb,
      params jsonb default '{}'::jsonb,
      headers jsonb default '{}'::jsonb,
      timeout_milliseconds int default 5000
    ) returns bigint language plpgsql security definer as $$
    declare
      v_id bigint;
    begin
      insert into public.http_calls (url, headers, body)
      values (url, headers, body)
      returning id into v_id;
      return v_id;
    end;
    $$;

    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      email text,
      phone text,
      full_name text,
      role text not null default 'job_seeker' check (role in ('job_seeker', 'employer')),
      preferred_locale text not null default 'ru',
      city text,
      phone_verified_at timestamptz,
      is_admin boolean not null default false,
      suspended_at timestamptz,
      suspended_by uuid,
      suspended_reason text
    );

    create or replace function public.is_admin() returns boolean
      language sql stable security definer set search_path = public as $$
      select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
    $$;

    create table public.admin_audit_log (
      id bigserial primary key,
      actor_id uuid,
      action text not null,
      target_type text,
      target_id text,
      meta jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );

    create or replace function public.admin_audit(
      p_action text,
      p_target_type text,
      p_target_id text,
      p_meta jsonb default '{}'::jsonb
    ) returns void language sql security definer set search_path = public as $$
      insert into public.admin_audit_log (actor_id, action, target_type, target_id, meta)
      values (auth.uid(), p_action, p_target_type, p_target_id, coalesce(p_meta, '{}'::jsonb));
    $$;

    create or replace function public.guard_profile_sensitive_columns()
    returns trigger language plpgsql as $$
    begin
      if tg_op = 'INSERT' and new.phone_verified_at is not null
         and coalesce(current_setting('app.granting_verification', true), '') <> '1' then
        raise exception 'phone_verified_at requires app.granting_verification';
      end if;
      if tg_op = 'UPDATE' then
        if new.phone_verified_at is distinct from old.phone_verified_at
           and coalesce(current_setting('app.granting_verification', true), '') <> '1' then
          raise exception 'phone_verified_at requires app.granting_verification';
        end if;
        if (new.is_admin is distinct from old.is_admin
            or new.suspended_at is distinct from old.suspended_at)
           and coalesce(current_setting('app.moderating', true), '') <> '1' then
          raise exception 'moderation flag requires app.moderating';
        end if;
      end if;
      return new;
    end;
    $$;

    create trigger trg_guard_profile_sensitive
      before insert or update on public.profiles
      for each row execute function public.guard_profile_sensitive_columns();

    create table public.user_preferences (
      profile_id uuid primary key references public.profiles(id) on delete cascade
    );
    create table public.notification_settings (
      profile_id uuid primary key references public.profiles(id) on delete cascade
    );
    create table public.notifications (
      id uuid primary key default gen_random_uuid(),
      recipient_id uuid not null references public.profiles(id) on delete cascade,
      type text not null,
      title text not null,
      body text,
      data jsonb not null default '{}'::jsonb
    );

    create table public.account_deletion_log (
      id bigserial primary key,
      user_id uuid not null,
      deleted_at timestamptz not null default now(),
      reason text,
      ip_hash text,
      meta jsonb not null default '{}'::jsonb
    );

    create table public.companies (
      id uuid primary key default gen_random_uuid(),
      owner_id uuid references public.profiles(id) on delete set null,
      name text not null,
      blocked_at timestamptz,
      blocked_by uuid,
      blocked_reason text
    );

    create table public.job_categories (
      id uuid primary key default gen_random_uuid(),
      name text not null,
      slug text not null unique,
      icon text,
      sort_order int not null default 0,
      is_active boolean not null default true,
      banner_url text
    );

    create table public.job_category_slug_history (
      slug text primary key,
      category_id uuid not null references public.job_categories(id) on delete cascade,
      retired_at timestamptz not null default now()
    );

    create table public.jobs (
      id uuid primary key default gen_random_uuid(),
      company_id uuid not null references public.companies(id) on delete cascade,
      category_id uuid references public.job_categories(id),
      title text not null,
      status text not null default 'draft',
      publish_at timestamptz,
      blocked_at timestamptz,
      blocked_by uuid,
      blocked_reason text
    );

    create table public.company_reviews (
      id uuid primary key default gen_random_uuid(),
      company_id uuid not null references public.companies(id) on delete cascade,
      hidden_at timestamptz,
      hidden_by uuid,
      hidden_reason text
    );

    create table public.worker_reviews (
      id uuid primary key default gen_random_uuid(),
      worker_id uuid not null references public.profiles(id) on delete cascade,
      hidden_at timestamptz,
      hidden_by uuid,
      hidden_reason text
    );

    create table public.telegram_links (
      profile_id uuid primary key references public.profiles(id) on delete cascade,
      telegram_chat_id text not null unique,
      username text,
      linked_at timestamptz not null default now()
    );

    create table public.telegram_link_tokens (
      token text primary key,
      profile_id uuid not null references public.profiles(id) on delete cascade,
      expires_at timestamptz not null default (now() + interval '15 minutes')
    );

    create table public.telegram_channels (
      id uuid primary key default gen_random_uuid(),
      category_id uuid not null references public.job_categories(id) on delete cascade,
      region text,
      chat_id text not null,
      title text,
      is_active boolean not null default true,
      created_at timestamptz not null default now(),
      unique (category_id, region)
    );

    -- Pre-0096 stub functions & duplicate catch-all rows to verify 0096 upgrades cleanly
    create or replace function public.handle_new_user() returns trigger language plpgsql as $$
    begin return new; end; $$;
    create trigger on_auth_user_created
      after insert on auth.users
      for each row execute function public.handle_new_user();

    create or replace function public.record_category_slug_rename() returns trigger language plpgsql as $$
    begin return new; end; $$;
    create trigger trg_job_categories_slug_history
      after update of slug on public.job_categories
      for each row execute function public.record_category_slug_rename();

    create or replace function public.telegram_channel_dispatch() returns trigger language plpgsql as $$
    begin return new; end; $$;
    create trigger trg_telegram_channel_dispatch
      after insert or update of status on public.jobs
      for each row execute function public.telegram_channel_dispatch();

    -- Pre-0096 6-arg overload + other admin RPCs whose grants 0096 tightens
    create or replace function public.admin_upsert_category(
      p_id uuid, p_name text, p_slug text, p_icon text, p_sort_order int, p_is_active boolean
    ) returns uuid language sql as $$ select gen_random_uuid(); $$;

    create or replace function public.admin_set_category_active(p_id uuid, p_active boolean)
      returns void language sql as $$ select null::void; $$;
    create or replace function public.admin_set_telegram_channel_active(p_id uuid, p_active boolean)
      returns void language sql as $$ select null::void; $$;
    create or replace function public.admin_set_setting(p_key text, p_value jsonb)
      returns void language sql as $$ select null::void; $$;
    create or replace function public.admin_dashboard_stats(p_days int default 30)
      returns jsonb language sql as $$ select '{}'::jsonb; $$;
    create or replace function public.admin_set_company_verification(p_company uuid, p_method text)
      returns void language sql as $$ select null::void; $$;
    create or replace function public.admin_unset_company_verification(p_company uuid, p_reason text default null)
      returns void language sql as $$ select null::void; $$;
    create or replace function public.admin_set_worker_verification(p_profile uuid, p_method text)
      returns void language sql as $$ select null::void; $$;
    create or replace function public.admin_unset_worker_verification(p_profile uuid, p_reason text default null)
      returns void language sql as $$ select null::void; $$;

    insert into public.job_categories (id, name, slug) values
      ('${catA}', 'Haydovchi', 'driver'),
      ('${catB}', 'Kuryer', 'courier');

    -- Seed two duplicate NULL-region rows on catA before 0096 runs!
    insert into public.telegram_channels (category_id, region, chat_id, title, is_active) values
      ('${catA}', null, '@old_driver_ch', 'Old Driver', false),
      ('${catA}', null, '@live_driver_ch', 'Live Driver', true);
  `);

  await db.exec(migration0096);
}, 30_000);

beforeEach(async () => {
  await db.exec(`
    truncate public.http_calls,
             public.admin_audit_log,
             public.notifications,
             public.account_deletion_log,
             public.telegram_link_tokens,
             public.telegram_links,
             public.company_reviews,
             public.worker_reviews,
             public.jobs,
             public.companies,
             auth.users
      restart identity cascade;

    delete from private.app_secrets;
    insert into private.app_secrets (name, value) values
      ('telegram_channel_post_url', 'https://edge.yollla.test/telegram-channel-post'),
      ('edge_shared_secret', 'edge-secret-0096'),
      ('telegram_gateway_token', 'tg-gw-token-0096');
  `);

  await db.query(
    `insert into auth.users (id, email, phone, phone_confirmed_at, raw_user_meta_data) values
       ($1, 'admin@yollla.uz', null, null, '{"role":"employer","locale":"uz"}'),
       ($2, 'seeker-a@yollla.uz', '998901234567', now(), '{"role":"BOGUS_ROLE"}'),
       ($3, 'seeker-b@yollla.uz', '998907654321', null, '{}'),
       ($4, 'emp@yollla.uz', null, null, '{"role":"employer","locale":"ru","full_name":"  Alisher  "}')`,
    [adminId, seekerA, seekerB, employerId],
  );

  await db.query(
    `select set_config('app.moderating', '1', false);`,
  );
  await db.query(`update public.profiles set is_admin = true, city = 'Toshkent' where id = $1`, [
    adminId,
  ]);
  await db.query(`update public.profiles set city = 'Toshkent' where id = $1`, [seekerA]);
  await db.query(`update public.profiles set city = 'Samarqand' where id = $1`, [seekerB]);
  await db.query(`select set_config('app.moderating', '0', false);`);
});

afterAll(async () => {
  await db.close();
});

describe("0096 — auth provisioning, phone confirm & account deletion", () => {
  it("clamps invalid signup role to job_seeker, defaults locale to uz, and syncs confirmed phone", async () => {
    const { rows } = await db.query<{
      id: string;
      role: string;
      preferred_locale: string;
      phone: string | null;
      phone_verified_at: string | null;
      full_name: string | null;
    }>(
      `select id, role, preferred_locale, phone, phone_verified_at, full_name
         from public.profiles
        where id in ($1, $2, $3)
        order by id`,
      [seekerA, seekerB, employerId],
    );

    const a = rows.find((r) => r.id === seekerA)!;
    const b = rows.find((r) => r.id === seekerB)!;
    const emp = rows.find((r) => r.id === employerId)!;

    expect(a.role).toBe("job_seeker");
    expect(a.preferred_locale).toBe("uz");
    expect(a.phone).toBe("+998901234567");
    expect(a.phone_verified_at).toBeTruthy();

    expect(b.role).toBe("job_seeker");
    expect(b.preferred_locale).toBe("uz");
    expect(b.phone_verified_at).toBeNull();

    expect(emp.role).toBe("employer");
    expect(emp.preferred_locale).toBe("ru");
    expect(emp.full_name).toBe("Alisher");
  });

  it("confirm_phone rejects unconfirmed users and syncs +phone once auth.users.phone_confirmed_at is set", async () => {
    await expect(
      asAuth(seekerB, (tx) => tx.query("select public.confirm_phone()")),
    ).rejects.toThrow(/phone not confirmed/);

    await db.query(
      `update auth.users set phone = '998931112233', phone_confirmed_at = now() where id = $1`,
      [seekerB],
    );

    await asAuth(seekerB, (tx) => tx.query("select public.confirm_phone()"));

    const { rows } = await db.query<{ phone: string; phone_verified_at: string }>(
      `select phone, phone_verified_at from public.profiles where id = $1`,
      [seekerB],
    );
    expect(rows[0].phone).toBe("+998931112233");
    expect(rows[0].phone_verified_at).toBeTruthy();
  });

  it("closes orphaned open, paused, and scheduled-draft jobs when an employer deletes their account", async () => {
    await db.query(
      `insert into public.companies (id, owner_id, name) values ($1, $2, 'Orphan LLC')`,
      [companyId, employerId],
    );
    const jOpen = "00000000-0000-0000-0000-000000000951";
    const jSched = "00000000-0000-0000-0000-000000000952";
    await db.query(
      `insert into public.jobs (id, company_id, category_id, title, status, publish_at) values
         ($1, $3, $4, 'Live Vacancy', 'open', null),
         ($2, $3, $4, 'Scheduled Vacancy', 'draft', now() + interval '2 hours')`,
      [jOpen, jSched, companyId, catA],
    );

    // Clear initial open-job dispatch HTTP call before testing account deletion
    await db.exec("truncate public.http_calls");

    // Authenticated callers cannot spoof log_account_deletion directly
    await expect(
      asAuth(seekerA, (tx) =>
        tx.query(`select public.log_account_deletion($1, 'spoof', null, '{}'::jsonb)`, [
          employerId,
        ]),
      ),
    ).rejects.toThrow(/permission denied/);

    await asService(async (tx) => {
      await tx.query(
        `select public.log_account_deletion($1, $2, 'abc123', '{}'::jsonb)`,
        [employerId, "x".repeat(800)],
      );
    });

    // Deleting auth.users cascades profiles -> companies.owner_id = NULL -> closes jobs!
    await db.query(`delete from auth.users where id = $1`, [employerId]);

    const { rows: jobs } = await db.query<{
      id: string;
      status: string;
      publish_at: string | null;
    }>(`select id, status, publish_at from public.jobs order by id`);
    expect(jobs).toEqual([
      { id: jOpen, status: "closed", publish_at: null },
      { id: jSched, status: "closed", publish_at: null },
    ]);

    const { rows: logs } = await db.query<{ reason: string }>(
      `select reason from public.account_deletion_log where user_id = $1`,
      [employerId],
    );
    expect(logs[0].reason.length).toBe(500);
  });
});

describe("0096 — Telegram link handshake & channel CMS / dispatch", () => {
  it("rotates 122-bit tokens in start_telegram_link and atomically re-binds stale chat_ids in complete_telegram_link", async () => {
    const t1Res = await asAuth(seekerA, (tx) =>
      tx.query<{ tok: string }>(`select public.start_telegram_link() as tok`),
    );
    const t2Res = await asAuth(seekerA, (tx) =>
      tx.query<{ tok: string }>(`select public.start_telegram_link() as tok`),
    );
    const tokA = t2Res.rows[0].tok;
    expect(tokA).toMatch(/^[0-9a-f]{32}$/);
    expect(tokA).not.toBe(t1Res.rows[0].tok);

    // Prior token for seekerA was replaced
    const staleTry = await asService((tx) =>
      tx.query<{ ok: boolean }>(
        `select public.complete_telegram_link($1, '777001', 'ali_uz') as ok`,
        [t1Res.rows[0].tok],
      ),
    );
    expect(staleTry.rows[0].ok).toBe(false);

    // Valid token binds chat 777001 -> seekerA
    const firstLink = await asService((tx) =>
      tx.query<{ ok: boolean }>(
        `select public.complete_telegram_link($1, '777001', 'ali_uz') as ok`,
        [tokA],
      ),
    );
    expect(firstLink.rows[0].ok).toBe(true);

    // Replaying consumed token returns false
    const replay = await asService((tx) =>
      tx.query<{ ok: boolean }>(
        `select public.complete_telegram_link($1, '777001', 'ali_uz') as ok`,
        [tokA],
      ),
    );
    expect(replay.rows[0].ok).toBe(false);

    // Now seekerB links the SAME Telegram chat 777001 (e.g., user created a new Yollla account):
    // must atomically move 777001 from seekerA to seekerB instead of failing with 23505!
    const tokBRes = await asAuth(seekerB, (tx) =>
      tx.query<{ tok: string }>(`select public.start_telegram_link() as tok`),
    );
    const rebind = await asService((tx) =>
      tx.query<{ ok: boolean }>(
        `select public.complete_telegram_link($1, '777001', 'bek_uz') as ok`,
        [tokBRes.rows[0].tok],
      ),
    );
    expect(rebind.rows[0].ok).toBe(true);

    const { rows: links } = await db.query<{
      profile_id: string;
      telegram_chat_id: string;
      username: string;
    }>(`select profile_id, telegram_chat_id, username from public.telegram_links`);
    expect(links).toEqual([
      { profile_id: seekerB, telegram_chat_id: "777001", username: "bek_uz" },
    ]);
  });

  it("deduplicated NULL-region catch-all channels and enforces uniqueness + blocked-job dispatch skip", async () => {
    const { rows: catchAlls } = await db.query<{ chat_id: string }>(
      `select chat_id from public.telegram_channels where category_id = $1 and region is null`,
      [catA],
    );
    expect(catchAlls).toEqual([{ chat_id: "@live_driver_ch" }]);

    // Inserting a second NULL-region catch-all channel for catA is rejected by partial unique index
    await expect(
      asAuth(adminId, (tx) =>
        tx.query(
          `select public.admin_upsert_telegram_channel(null, $1, '', '@dup_driver_ch', 'Dup', true)`,
          [catA],
        ),
      ),
    ).rejects.toThrow(/duplicate key/);

    // Blocked company job does NOT fire telegram_channel_dispatch
    await db.query(
      `insert into public.companies (id, owner_id, name, blocked_at) values ($1, $2, 'Blocked Co', now())`,
      [companyId, employerId],
    );
    await db.query(
      `insert into public.jobs (company_id, category_id, title, status) values ($1, $2, 'Spam', 'open')`,
      [companyId, catA],
    );
    const { rows: blockedCalls } = await db.query(`select * from public.http_calls`);
    expect(blockedCalls).toHaveLength(0);

    // Unblocked company + open job DOES fire telegram_channel_dispatch
    await db.query(`update public.companies set blocked_at = null where id = $1`, [companyId]);
    await db.query(
      `insert into public.jobs (company_id, category_id, title, status) values ($1, $2, 'Haydovchi 5*2', 'open')`,
      [companyId, catA],
    );
    const { rows: liveCalls } = await db.query<{ url: string }>(
      `select url from public.http_calls`,
    );
    expect(liveCalls).toHaveLength(1);
    expect(liveCalls[0].url).toBe("https://edge.yollla.test/telegram-channel-post");
  });
});

describe("0096 — Category CMS, Moderation, Broadcast & SMS Hook", () => {
  it("unifies admin_upsert_category with slug/HTTPS validation, retired-slug collision check, and rename-back cleanup", async () => {
    // Reject invalid slug & non-HTTPS banner
    await expect(
      asAuth(adminId, (tx) =>
        tx.query(
          `select public.admin_upsert_category(null, 'Bad Slug', 'Bad/Slug!', null, 0, true, null)`,
        ),
      ),
    ).rejects.toThrow(/slug must be lowercase/);

    await expect(
      asAuth(adminId, (tx) =>
        tx.query(
          `select public.admin_upsert_category(null, 'Good', 'good-slug', null, 0, true, 'http://insecure.example/b.png')`,
        ),
      ),
    ).rejects.toThrow(/https URL/);

    // Rename catA: 'driver' -> 'auto-driver' (records 'driver' in job_category_slug_history)
    await asAuth(adminId, (tx) =>
      tx.query(
        `select public.admin_upsert_category($1, 'Avto haydovchi', 'auto-driver', null, 1, true, 'https://cdn.yollla.uz/b.jpg')`,
        [catA],
      ),
    );

    // Another category (catB) CANNOT hijack retired slug 'driver'
    await expect(
      asAuth(adminId, (tx) =>
        tx.query(
          `select public.admin_upsert_category($1, 'Kuryer', 'driver', null, 2, true, null)`,
          [catB],
        ),
      ),
    ).rejects.toThrow(/retired category redirect/);

    // catA CAN rename back to 'driver' — and doing so cleans up the self-redirect in history!
    await asAuth(adminId, (tx) =>
      tx.query(
        `select public.admin_upsert_category($1, 'Haydovchi', 'driver', null, 1, true, null)`,
        [catA],
      ),
    );
    const { rows: hist } = await db.query<{ slug: string }>(
      `select slug from public.job_category_slug_history order by slug`,
    );
    expect(hist).toEqual([{ slug: "auto-driver" }]);
  });

  it("blocks self-demotion & self-suspension, rejects missing moderation targets, and supports multi-call admin_broadcast", async () => {
    await expect(
      asAuth(adminId, (tx) =>
        tx.query(`select public.admin_set_profile_admin($1, false)`, [adminId]),
      ),
    ).rejects.toThrow(/cannot_modify_self/);

    await expect(
      asAuth(adminId, (tx) =>
        tx.query(`select public.admin_set_profile_suspended($1, true, 'oops')`, [adminId]),
      ),
    ).rejects.toThrow(/cannot_modify_self/);

    await expect(
      asAuth(adminId, (tx) =>
        tx.query(
          `select public.admin_set_job_blocked('00000000-0000-0000-0000-999999999999', true, 'x')`,
        ),
      ),
    ).rejects.toThrow(/job not found/);

    // Suspend seekerB -> excluded from broadcast; two broadcasts in SAME transaction succeed!
    await asAuth(adminId, async (tx) => {
      await tx.query(`select public.admin_set_profile_suspended($1, true, 'spam')`, [
        seekerB,
      ]);
      const b1 = await tx.query<{ n: number }>(
        `select public.admin_broadcast('Yangilik 1', 'Matn 1', 'seekers', null, false) as n`,
      );
      const b2 = await tx.query<{ n: number }>(
        `select public.admin_broadcast('Yangilik 2', 'Matn 2', 'employers', null, true) as n`,
      );
      expect(b1.rows[0].n).toBe(1); // only seekerA (seekerB is suspended)
      expect(b2.rows[0].n).toBe(2); // adminId + employerId
    });

    // send_sms_telegram falls back cleanly to app.telegram_gateway_token GUC when vault row absent
    await db.exec(`delete from private.app_secrets where name = 'telegram_gateway_token'`);
    await db.query(`select set_config('app.telegram_gateway_token', 'guc-tok-99', false)`);
    const smsRes = await db.query<{ res: Record<string, unknown> }>(
      `select public.send_sms_telegram('{"user":{"phone":"998901234567"},"sms":{"otp":"654321"}}'::jsonb) as res`,
    );
    expect(smsRes.rows[0].res).toEqual({});
    const { rows: gwCalls } = await db.query<{ url: string; headers: { Authorization: string } }>(
      `select url, headers from public.http_calls order by id desc limit 1`,
    );
    expect(gwCalls[0].url).toBe("https://gatewayapi.telegram.org/sendVerificationMessage");
    expect(gwCalls[0].headers.Authorization).toBe("Bearer guc-tok-99");
  });
});
