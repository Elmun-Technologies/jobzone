// @vitest-environment node
// Exercises migration 0095 in PGlite:
//   - guard_job_publish() free-first-vacancy & blocked-company enforcement
//   - publish_due_jobs() null-posted_by safety, blocked-company skip, and grants
//   - buy_promotion() wallet-funded tier publish, scheduled-draft preservation,
//     strict live upgrades, and insufficient_funds / not_an_upgrade guards
//   - apply_promotion() monotonic tier preservation (never downgrades premium -> brand/null)
//   - create_listing_order() anti-bait-and-switch when an active payment_transaction exists
//   - payment_transactions_payme_active_order_idx partial unique index
//   - gateway_settle_order() cross-provider cancellation immunity, amount_mismatch check,
//     and non-negative top-up refund guard
//   - direct PostgREST RLS & admin finance RPC hardening.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();

const migration0095 = readFileSync(
  new URL(
    "../../supabase/migrations/0095_wallet_monetization_and_gateway_hardening.sql",
    import.meta.url,
  ),
  "utf8",
);

const employerA = "00000000-0000-0000-0000-000000000101";
const employerB = "00000000-0000-0000-0000-000000000102";
const adminUser = "00000000-0000-0000-0000-000000000105";

const companyA = "00000000-0000-0000-0000-000000000201";
const companyB = "00000000-0000-0000-0000-000000000202";

const job1 = "00000000-0000-0000-0000-000000000301";
const job2 = "00000000-0000-0000-0000-000000000302";
const job3 = "00000000-0000-0000-0000-000000000303";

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

    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;

    create table public.profiles (
      id uuid primary key,
      is_admin boolean not null default false
    );

    create or replace function public.is_admin() returns boolean
      language sql stable security definer set search_path = public as $$
      select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
    $$;

    create table public.admin_audit_log (
      id uuid primary key default gen_random_uuid(),
      actor_id uuid,
      action text not null,
      target_type text not null,
      target_id text not null,
      meta jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );

    create or replace function public.admin_audit(
      p_action text, p_target_type text, p_target_id text, p_meta jsonb default '{}'::jsonb
    ) returns void language plpgsql security definer set search_path = public as $$
    begin
      insert into public.admin_audit_log (actor_id, action, target_type, target_id, meta)
      values (auth.uid(), p_action, p_target_type, p_target_id, coalesce(p_meta, '{}'::jsonb));
    end;
    $$;

    create table public.companies (
      id uuid primary key default gen_random_uuid(),
      owner_id uuid not null references public.profiles(id) on delete cascade,
      name text not null,
      blocked_at timestamptz,
      created_at timestamptz not null default now()
    );

    create table public.jobs (
      id uuid primary key default gen_random_uuid(),
      company_id uuid not null references public.companies(id) on delete cascade,
      posted_by uuid references public.profiles(id) on delete set null,
      title text not null,
      status text not null default 'draft' check (status in ('draft', 'open', 'paused', 'closed')),
      publish_at timestamptz,
      posted_at timestamptz,
      expires_at timestamptz,
      first_published_at timestamptz,
      boost_kind text check (boost_kind in ('top', 'featured', 'brand', 'premium')),
      boosted_until timestamptz,
      created_at timestamptz not null default now()
    );

    create table public.notifications (
      id uuid primary key default gen_random_uuid(),
      recipient_id uuid not null references public.profiles(id) on delete cascade,
      type text not null,
      title text not null,
      body text,
      data jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );

    create table public.promotion_products (
      code text primary key,
      name text not null,
      kind text not null check (kind in ('base', 'featured', 'top', 'ai', 'job_post', 'tier')),
      price_uzs numeric not null default 0 check (price_uzs >= 0),
      duration_days int,
      is_active boolean not null default true,
      sort_order int not null default 0
    );

    insert into public.promotion_products (code, name, kind, price_uzs, duration_days, is_active, sort_order) values
      ('job_post',      'Vakansiya joylash', 'job_post', 99000, null, true, 10),
      ('tier_standard', 'Standart',          'tier',     39900, null, true, 10),
      ('tier_brand',    'Brend',             'tier',     79900, null, true, 11),
      ('tier_premium',  'Premium',           'tier',     99900, null, true, 12),
      ('top_7',         '7 kun TOP',         'top',      35000, 7,    false, 3);

    create table public.promotion_orders (
      id uuid primary key default gen_random_uuid(),
      company_id uuid not null references public.companies(id) on delete cascade,
      job_id uuid references public.jobs(id) on delete set null,
      product_code text not null references public.promotion_products(code),
      amount_uzs numeric not null default 0,
      status text not null default 'pending'
        check (status in ('pending', 'paid', 'cancelled', 'refunded')),
      external_ref text,
      created_by uuid references public.profiles(id) on delete set null,
      created_at timestamptz not null default now(),
      paid_at timestamptz
    );

    create table public.wallet_transactions (
      id uuid primary key default gen_random_uuid(),
      company_id uuid not null references public.companies(id) on delete cascade,
      kind text not null check (kind in ('topup', 'spend', 'refund', 'bonus')),
      amount_uzs numeric not null,
      status text not null default 'completed'
        check (status in ('pending', 'completed', 'cancelled')),
      description text,
      external_ref text,
      created_by uuid references public.profiles(id) on delete set null,
      created_at timestamptz not null default now(),
      completed_at timestamptz
    );

    create table public.payment_transactions (
      id uuid primary key default gen_random_uuid(),
      provider text not null check (provider in ('payme', 'click', 'rahmat')),
      provider_txn_id text not null,
      order_id uuid not null,
      order_kind text not null default 'promotion' check (order_kind in ('promotion', 'topup')),
      amount_uzs numeric not null,
      state int not null default 1 check (state in (1, 2, -1, -2)),
      create_time bigint not null,
      perform_time bigint,
      cancel_time bigint,
      reason int,
      created_at timestamptz not null default now(),
      unique (provider, provider_txn_id)
    );

    create or replace function public.admin_set_order_status(p_id uuid, p_status text)
      returns void language plpgsql security definer set search_path = public as $$
    begin end;
    $$;
    create or replace function public.admin_set_product_price(p_code text, p_price_uzs numeric, p_is_active boolean)
      returns void language plpgsql security definer set search_path = public as $$
    begin
      if not public.is_admin() then raise exception 'admin only'; end if;
      update public.promotion_products
         set price_uzs = p_price_uzs, is_active = p_is_active
       where code = p_code;
    end;
    $$;

    alter table public.promotion_orders enable row level security;
    alter table public.wallet_transactions enable row level security;

    create policy "orders select own" on public.promotion_orders
      for select to authenticated
      using (exists (select 1 from public.companies c where c.id = promotion_orders.company_id and c.owner_id = auth.uid()));
    create policy "wallet select own" on public.wallet_transactions
      for select to authenticated
      using (exists (select 1 from public.companies c where c.id = wallet_transactions.company_id and c.owner_id = auth.uid()));

    grant usage on schema public, auth to anon, authenticated, service_role;
    grant select, insert, update on public.companies, public.jobs, public.promotion_orders, public.wallet_transactions to authenticated;
    grant select on public.promotion_products to anon, authenticated, service_role;
    grant all on all tables in schema public to service_role;
  `);

  await db.exec(migration0095);

  await db.exec(`
    create trigger trg_guard_job_publish
      before insert or update of status on public.jobs
      for each row execute function public.guard_job_publish();

    create trigger trg_apply_promotion
      before update on public.promotion_orders
      for each row execute function public.apply_promotion();
  `);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec(`
    truncate public.payment_transactions,
             public.wallet_transactions,
             public.promotion_orders,
             public.notifications,
             public.jobs,
             public.companies,
             public.admin_audit_log,
             public.profiles
      restart identity cascade;
  `);
  await db.query(
    `insert into public.profiles (id, is_admin) values ($1, false), ($2, false), ($3, true)`,
    [employerA, employerB, adminUser],
  );
  await db.query(
    `insert into public.companies (id, owner_id, name) values ($1, $2, 'Alpha Co'), ($3, $4, 'Beta Co')`,
    [companyA, employerA, companyB, employerB],
  );
});

describe("0095 wallet, listing tiers, promotions, and gateway hardening", () => {
  it("allows first free publish, blocks unpaid 2nd publish, and blocks moderated companies", async () => {
    await db.query(
      `insert into public.jobs (id, company_id, posted_by, title, status) values
       ($1, $2, $3, 'First Free', 'draft'),
       ($4, $2, $3, 'Second Paid', 'draft')`,
      [job1, companyA, employerA, job2],
    );

    await asAuth(employerA, async (tx) => {
      await tx.query(`update public.jobs set status = 'open' where id = $1`, [job1]);
    });

    const firstRow = await db.query<{ status: string; first_published_at: string | null }>(
      `select status, first_published_at from public.jobs where id = $1`,
      [job1],
    );
    expect(firstRow.rows[0]?.status).toBe("open");
    expect(firstRow.rows[0]?.first_published_at).toBeTruthy();

    await expect(
      asAuth(employerA, (tx) =>
        tx.query(`update public.jobs set status = 'open' where id = $1`, [job2]),
      ),
    ).rejects.toThrow(/payment_required/);

    await db.query(`update public.companies set blocked_at = now() where id = $1`, [
      companyB,
    ]);
    await db.query(
      `insert into public.jobs (id, company_id, posted_by, title, status)
       values ($1, $2, $3, 'Blocked First', 'draft')`,
      [job3, companyB, employerB],
    );
    await expect(
      asAuth(employerB, (tx) =>
        tx.query(`update public.jobs set status = 'open' where id = $1`, [job3]),
      ),
    ).rejects.toThrow(/company_blocked/);
  });

  it("publish_due_jobs handles null posted_by without crashing and is restricted to service_role", async () => {
    // Give companyA a prior published job so job2 is a 2nd unpaid scheduled draft.
    await db.query(
      `insert into public.jobs (id, company_id, posted_by, title, status, first_published_at)
       values ($1, $2, $3, 'Already Published', 'closed', now() - interval '2 days')`,
      [job1, companyA, employerA],
    );
    await db.query(
      `insert into public.jobs (id, company_id, posted_by, title, status, publish_at)
       values ($1, $2, null, 'Orphan Poster Scheduled', 'draft', now() - interval '1 minute')`,
      [job2, companyA],
    );

    await expect(
      asAuth(employerA, (tx) => tx.query(`select public.publish_due_jobs()`)),
    ).rejects.toThrow(/permission denied/);

    const res = await asService((tx) =>
      tx.query<{ publish_due_jobs: number }>(`select public.publish_due_jobs()`),
    );
    expect(res.rows[0]?.publish_due_jobs).toBe(0);

    const notif = await db.query<{ recipient_id: string }>(
      `select recipient_id from public.notifications`,
    );
    expect(notif.rows).toHaveLength(1);
    expect(notif.rows[0]?.recipient_id).toBe(employerA);
  });

  it("buy_promotion supports wallet-funded tier publish, scheduled drafts, and strict live upgrades", async () => {
    // Credit 270 000 UZS to companyA wallet.
    await db.query(
      `insert into public.wallet_transactions (company_id, kind, amount_uzs, status, completed_at)
       values ($1, 'topup', 270000, 'completed', now())`,
      [companyA],
    );
    await db.query(
      `insert into public.jobs (id, company_id, posted_by, title, status, first_published_at)
       values ($1, $2, $3, 'First Free', 'open', now() - interval '1 day')`,
      [job1, companyA, employerA],
    );
    await db.query(
      `insert into public.jobs (id, company_id, posted_by, title, status)
       values ($1, $2, $3, 'Second Unscheduled Draft', 'draft')`,
      [job2, companyA, employerA],
    );
    await db.query(
      `insert into public.jobs (id, company_id, posted_by, title, status, publish_at)
       values ($1, $2, $3, 'Third Scheduled Draft', 'draft', now() + interval '3 days')`,
      [job3, companyA, employerA],
    );

    // 1. Buy tier_brand (69 900) for unscheduled draft job2 -> opens immediately!
    await asAuth(employerA, (tx) =>
      tx.query(`select public.buy_promotion($1, 'tier_brand')`, [job2]),
    );
    const j2AfterBrand = await db.query<{ status: string; boost_kind: string | null }>(
      `select status, boost_kind from public.jobs where id = $1`,
      [job2],
    );
    expect(j2AfterBrand.rows[0]).toEqual({ status: "open", boost_kind: "brand" });

    // 2. Re-buying tier_brand or tier_standard on live brand job2 fails as not_an_upgrade.
    await expect(
      asAuth(employerA, (tx) =>
        tx.query(`select public.buy_promotion($1, 'tier_brand')`, [job2]),
      ),
    ).rejects.toThrow(/not_an_upgrade/);
    await expect(
      asAuth(employerA, (tx) =>
        tx.query(`select public.buy_promotion($1, 'tier_standard')`, [job2]),
      ),
    ).rejects.toThrow(/not_an_upgrade/);

    // 3. Upgrading live brand job2 -> tier_premium (99 900) succeeds!
    await asAuth(employerA, (tx) =>
      tx.query(`select public.buy_promotion($1, 'tier_premium')`, [job2]),
    );
    const j2AfterPremium = await db.query<{ boost_kind: string | null }>(
      `select boost_kind from public.jobs where id = $1`,
      [job2],
    );
    expect(j2AfterPremium.rows[0]?.boost_kind).toBe("premium");

    // 4. Scheduled draft job3 bought with tier_brand (69 900) stays 'draft' with schedule intact!
    await asAuth(employerA, (tx) =>
      tx.query(`select public.buy_promotion($1, 'tier_brand')`, [job3]),
    );
    const j3 = await db.query<{
      status: string;
      boost_kind: string | null;
      publish_at: string | null;
    }>(`select status, boost_kind, publish_at from public.jobs where id = $1`, [job3]);
    expect(j3.rows[0]?.status).toBe("draft");
    expect(j3.rows[0]?.boost_kind).toBe("brand");
    expect(j3.rows[0]?.publish_at).toBeTruthy();

    // Remaining balance: 270000 - 79900 - 99900 - 79900 = 10300 -> cannot buy another tier.
    const bal = await db.query<{ b: string }>(
      `select coalesce(sum(amount_uzs), 0)::text as b
       from public.wallet_transactions
       where company_id = $1 and status = 'completed'`,
      [companyA],
    );
    expect(Number(bal.rows[0]?.b)).toBe(10300);

    await expect(
      asAuth(employerA, (tx) =>
        tx.query(`select public.buy_promotion($1, 'tier_brand')`, [job1]),
      ),
    ).rejects.toThrow(/insufficient_funds/);
  });

  it("prevents mid-checkout tier bait-and-switch, monotonic downgrade, and cross-gateway cancel wipeout", async () => {
    await db.query(
      `insert into public.jobs (id, company_id, posted_by, title, status, first_published_at)
       values ($1, $2, $3, 'First', 'open', now() - interval '1 day'),
              ($4, $2, $3, 'Draft Target', 'draft', null)`,
      [job1, companyA, employerA, job2],
    );

    // Employer creates a Standart (39 900) order.
    const ord1Res = await asAuth(employerA, (tx) =>
      tx.query<{ order_id: string; amount_uzs: string }>(
        `select * from public.create_listing_order($1, 'tier_standard')`,
        [job2],
      ),
    );
    const order1 = ord1Res.rows[0]!;
    expect(Number(order1.amount_uzs)).toBe(39900);

    // Payme opens a state=1 transaction locking 39 900 on order1.
    const txnRes = await db.query<{ id: string }>(
      `insert into public.payment_transactions
         (provider, provider_txn_id, order_id, order_kind, amount_uzs, state, create_time)
       values ('payme', 'payme-1', $1, 'promotion', 39900, 1, 1700000000000)
       returning id`,
      [order1.order_id],
    );
    const paymeTxnId = txnRes.rows[0]!.id;

    // A concurrent second Payme state=1 txn on the same order is blocked by the partial unique index!
    await expect(
      db.query(
        `insert into public.payment_transactions
           (provider, provider_txn_id, order_id, order_kind, amount_uzs, state, create_time)
         values ('payme', 'payme-2', $1, 'promotion', 39900, 1, 1700000000001)`,
        [order1.order_id],
      ),
    ).rejects.toThrow(/duplicate key|unique/i);

    // Employer switches UI to Premium (99 900) mid-checkout -> MUST mint a fresh order2!
    const ord2Res = await asAuth(employerA, (tx) =>
      tx.query<{ order_id: string; amount_uzs: string }>(
        `select * from public.create_listing_order($1, 'tier_premium')`,
        [job2],
      ),
    );
    const order2 = ord2Res.rows[0]!;
    expect(order2.order_id).not.toBe(order1.order_id);
    expect(Number(order2.amount_uzs)).toBe(99900);

    // Settling order2 (99 900) first makes job2 live with boost_kind = 'premium'.
    await asService((tx) =>
      tx.query(`select public.gateway_settle_order($1, 'paid', 'click-999')`, [
        order2.order_id,
      ]),
    );
    // Settling the older Standart order1 AFTER order2 MUST NOT downgrade premium -> null!
    await db.query(`update public.payment_transactions set state = 2 where id = $1`, [
      paymeTxnId,
    ]);
    await asService((tx) =>
      tx.query(`select public.gateway_settle_order($1, 'paid', $2)`, [
        order1.order_id,
        paymeTxnId,
      ]),
    );
    const j2 = await db.query<{ status: string; boost_kind: string | null }>(
      `select status, boost_kind from public.jobs where id = $1`,
      [job2],
    );
    expect(j2.rows[0]).toEqual({ status: "open", boost_kind: "premium" });

    // A cancelled sibling gateway attempt on order2 MUST NOT wipe out its 'paid' status!
    const cancelRes = await asService((tx) =>
      tx.query<{ gateway_settle_order: boolean }>(
        `select public.gateway_settle_order($1, 'cancelled', 'rahmat-expired')`,
        [order2.order_id],
      ),
    );
    expect(cancelRes.rows[0]?.gateway_settle_order).toBe(false);
    const ord2After = await db.query<{ status: string }>(
      `select status from public.promotion_orders where id = $1`,
      [order2.order_id],
    );
    expect(ord2After.rows[0]?.status).toBe("paid");
  });

  it("protects completed wallet top-ups against sibling cancellation, underpaid settlement, and negative admin debits", async () => {
    const topupRes = await asAuth(employerA, (tx) =>
      tx.query<{ order_id: string; amount_uzs: string }>(
        `select * from public.create_topup_order(50000, $1)`,
        [companyA],
      ),
    );
    const topupId = topupRes.rows[0]!.order_id;

    // Underpaid gateway txn (10 000 vs 50 000) is rejected by gateway_settle_order!
    const badTxn = await db.query<{ id: string }>(
      `insert into public.payment_transactions
         (provider, provider_txn_id, order_id, order_kind, amount_uzs, state, create_time)
       values ('click', 'click-under', $1, 'topup', 10000, 1, 1700000000000)
       returning id`,
      [topupId],
    );
    await expect(
      asService((tx) =>
        tx.query(`select public.gateway_settle_order($1, 'paid', $2)`, [
          topupId,
          badTxn.rows[0]!.id,
        ]),
      ),
    ).rejects.toThrow(/amount_mismatch/);

    // Legitimate 50 000 txn settles top-up to completed.
    const goodTxn = await db.query<{ id: string }>(
      `insert into public.payment_transactions
         (provider, provider_txn_id, order_id, order_kind, amount_uzs, state, create_time)
       values ('payme', 'payme-50k', $1, 'topup', 50000, 2, 1700000000000)
       returning id`,
      [topupId],
    );
    const settled = await asService((tx) =>
      tx.query<{ gateway_settle_order: boolean }>(
        `select public.gateway_settle_order($1, 'paid', $2)`,
        [topupId, goodTxn.rows[0]!.id],
      ),
    );
    expect(settled.rows[0]?.gateway_settle_order).toBe(true);

    // Sibling 'cancelled' callback CANNOT wipe out the completed 50 000 credit!
    const sibCancel = await asService((tx) =>
      tx.query<{ gateway_settle_order: boolean }>(
        `select public.gateway_settle_order($1, 'cancelled', 'click-under')`,
        [topupId],
      ),
    );
    expect(sibCancel.rows[0]?.gateway_settle_order).toBe(false);

    // Admin debit exceeding 50 000 fails with insufficient_funds.
    await expect(
      asAuth(adminUser, (tx) =>
        tx.query(
          `select public.admin_credit_wallet($1, -60000, 'spend', 'Overdraft attempt')`,
          [companyA],
        ),
      ),
    ).rejects.toThrow(/insufficient_funds/);

    // Direct client PostgREST insert on promotion_orders stamps catalog price (cannot forge 1 UZS).
    const directOrd = await asAuth(employerA, (tx) =>
      tx.query<{ amount_uzs: string }>(
        `insert into public.promotion_orders (company_id, product_code, amount_uzs, status, created_by)
         values ($1, 'tier_premium', 1, 'pending', $2)
         returning amount_uzs::text`,
        [companyA, employerA],
      ),
    );
    expect(Number(directOrd.rows[0]?.amount_uzs)).toBe(99900);
  });
});
