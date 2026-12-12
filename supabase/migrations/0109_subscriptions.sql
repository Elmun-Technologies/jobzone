-- 0109_subscriptions.sql
-- Monthly subscriptions for both sides of the marketplace.
--
-- Product decision: posting stays free (0100) and browsing stays open. What a
-- subscription sells is an advantage, not access:
--
--   seeker    Bepul 0 · Start 25 000 · Plus 50 000 · Pro 100 000
--   employer  Bepul 0 · Start 100 000 · Business 200 000 · Pro 300 000
--
-- The first rule this migration enforces is the seeker's headline one, "early
-- access": a premium vacancy (monthly pay above 5 000 000 so'm, or posted by a
-- Pro employer) takes applications from subscribers at once and from everyone
-- else 48 hours after it was posted. The vacancy itself is visible to all from
-- the first minute, so an employer never loses reach and invariant #3 (a
-- posted vacancy is visible everywhere) holds.
--
-- Everything is dormant behind one switch, like paid listings (0100):
--
--   platform_settings['subscriptions'] =
--     {"enabled": false, "premium_salary_uzs": 5000000,
--      "early_access_hours": 48, "usd_uzs": 12500}
--
-- With enabled = false nothing is gated and nothing can be bought, so this
-- migration changes no behavior until the admin turns it on (after the clients
-- that sell and explain the plans have shipped).
--
-- Shape:
--   subscription_plans    the catalog: price, period and an `entitlements`
--                         jsonb the admin can retune without a migration. The
--                         free plan of each audience is a row too (rank 0), so
--                         free limits live in the same place as paid ones.
--   subscription_orders   one purchase intent, owned by a USER (a seeker has no
--                         company, so the company-scoped promotion_orders /
--                         wallet rails could not carry it). Paid through the
--                         same gateways: gateway_order / gateway_settle_order
--                         learn a third order kind.
--   subscriptions         paid periods. A plan is in force while now() is
--                         inside a non-cancelled period; the highest rank wins.
--
-- Clients never write any of the three tables (invariant #5): orders are made
-- by create_subscription_order(), periods only by the gateway settle, the
-- wallet purchase or an admin grant.

-- ---------------------------------------------------------------------------
-- 1. The switch and its readers
-- ---------------------------------------------------------------------------
insert into public.platform_settings (key, value)
values ('subscriptions', jsonb_build_object(
  'enabled', false,
  'premium_salary_uzs', 5000000,
  'early_access_hours', 48,
  'usd_uzs', 12500))
on conflict (key) do nothing;

-- A number out of the settings object, or the default when the key is missing
-- or was saved as something that is not a plain non-negative number
-- (admin_set_setting stores whatever jsonb it is given).
create or replace function public._subscription_setting(p_key text, p_default numeric)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select case
              when jsonb_typeof(s.value -> p_key) = 'number' then (s.value ->> p_key)::numeric
              when s.value ->> p_key ~ '^[0-9]+(\.[0-9]+)?$' then (s.value ->> p_key)::numeric
            end
       from public.platform_settings s
      where s.key = 'subscriptions'),
    p_default);
$$;

revoke all on function public._subscription_setting(text, numeric) from public, anon, authenticated;

create or replace function public.subscriptions_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select s.value -> 'enabled' = 'true'::jsonb
       from public.platform_settings s
      where s.key = 'subscriptions'),
    false);
$$;

revoke all on function public.subscriptions_enabled() from public;
grant execute on function public.subscriptions_enabled() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Catalog
-- ---------------------------------------------------------------------------
-- `entitlements` keys are flags (true) or monthly limits (a number; -1 means
-- no limit). Each plan carries its full set: there is no inheritance to
-- resolve at read time, and the admin sees exactly what a plan gives.
create table if not exists public.subscription_plans (
  code          text primary key,
  audience      text not null check (audience in ('seeker', 'employer')),
  -- 0 is the free plan everyone of that audience has; a higher rank wins.
  rank          int  not null check (rank between 0 and 9),
  name          text not null,
  price_uzs     numeric not null check (price_uzs >= 0 and price_uzs = trunc(price_uzs)),
  duration_days int  not null default 30 check (duration_days between 1 and 366),
  entitlements  jsonb not null default '{}'::jsonb
                  check (jsonb_typeof(entitlements) = 'object'),
  is_active     boolean not null default true,
  sort_order    int  not null default 0,
  updated_at    timestamptz not null default now(),
  unique (audience, rank),
  -- The free plan costs nothing and cannot be switched off; a paid one costs
  -- something.
  check ((rank = 0) = (price_uzs = 0)),
  check (rank > 0 or is_active)
);

alter table public.subscription_plans enable row level security;

-- The price list is public: a guest on the web reads it before signing in.
drop policy if exists "subscription_plans readable by all" on public.subscription_plans;
create policy "subscription_plans readable by all"
  on public.subscription_plans for select using (true);
-- No write policy: the catalog changes only through admin_set_plan().
revoke insert, update, delete, truncate on public.subscription_plans from anon, authenticated;

insert into public.subscription_plans
  (code, audience, rank, name, price_uzs, sort_order, entitlements) values
  ('seeker_free', 'seeker', 0, 'Bepul', 0, 10,
   '{"saved_searches": 2}'),
  ('seeker_start', 'seeker', 1, 'Start', 25000, 11,
   '{"early_access": true, "premium_collections": true, "instant_alerts": true,
     "saved_searches": -1}'),
  ('seeker_plus', 'seeker', 2, 'Plus', 50000, 12,
   '{"early_access": true, "premium_collections": true, "instant_alerts": true,
     "saved_searches": -1, "application_priority": true, "resume_priority": true,
     "resume_views": true}'),
  ('seeker_pro', 'seeker', 3, 'Pro', 100000, 13,
   '{"early_access": true, "premium_collections": true, "instant_alerts": true,
     "saved_searches": -1, "application_priority": true, "resume_priority": true,
     "resume_views": true, "resume_broadcast": 20, "fast_verification": true}'),
  ('employer_free', 'employer', 0, 'Bepul', 0, 20,
   '{"candidate_contacts": 3}'),
  ('employer_start', 'employer', 1, 'Start', 100000, 21,
   '{"applicant_filters": true, "screening_autosort": true,
     "candidate_contacts": 20, "candidate_invites": 10, "brand_listings": 1}'),
  ('employer_business', 'employer', 2, 'Business', 200000, 22,
   '{"applicant_filters": true, "screening_autosort": true,
     "candidate_contacts": 100, "candidate_invites": 50, "brand_listings": 3,
     "vetted_shortlist": true, "analytics": true, "team_seats": true}'),
  ('employer_pro', 'employer', 3, 'Pro', 300000, 23,
   '{"applicant_filters": true, "screening_autosort": true,
     "candidate_contacts": -1, "candidate_invites": -1, "premium_listings": true,
     "vetted_shortlist": true, "verified_shortlist": true,
     "premium_employer": true, "analytics": true, "team_seats": true}')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Orders and paid periods
-- ---------------------------------------------------------------------------
create table if not exists public.subscription_orders (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  plan_code    text not null references public.subscription_plans(code),
  -- The catalog price at the moment the order was made. The gateways charge
  -- this, so a later price change never re-prices an open checkout.
  amount_uzs   numeric not null check (amount_uzs > 0),
  status       text not null default 'pending'
                 check (status in ('pending', 'paid', 'cancelled', 'refunded')),
  external_ref text,
  created_at   timestamptz not null default now(),
  paid_at      timestamptz
);
create index if not exists subscription_orders_user_idx
  on public.subscription_orders (user_id, created_at desc);

create table if not exists public.subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  plan_code    text not null references public.subscription_plans(code),
  starts_at    timestamptz not null default now(),
  ends_at      timestamptz not null,
  source       text not null check (source in ('gateway', 'wallet', 'admin')),
  order_id     uuid references public.subscription_orders(id) on delete set null,
  -- Set by a refund or an admin revoke; a cancelled period gives nothing.
  cancelled_at timestamptz,
  granted_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists subscriptions_user_idx
  on public.subscriptions (user_id, ends_at desc);
-- One order pays for one period: a replayed gateway callback cannot mint two.
create unique index if not exists subscriptions_order_idx
  on public.subscriptions (order_id) where order_id is not null;

alter table public.subscription_orders enable row level security;
alter table public.subscriptions enable row level security;

drop policy if exists "subscription_orders readable by owner or admin" on public.subscription_orders;
create policy "subscription_orders readable by owner or admin"
  on public.subscription_orders for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "subscriptions readable by owner or admin" on public.subscriptions;
create policy "subscriptions readable by owner or admin"
  on public.subscriptions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- No insert/update/delete policy on either table, and no table privilege to
-- lean on: a client can neither pay itself nor extend itself.
revoke all on public.subscription_orders from anon;
revoke all on public.subscriptions from anon;
revoke insert, update, delete, truncate on public.subscription_orders from authenticated;
revoke insert, update, delete, truncate on public.subscriptions from authenticated;

-- ---------------------------------------------------------------------------
-- 4. Which plan is in force
-- ---------------------------------------------------------------------------
-- The audience follows the account's one role (an employer is whoever
-- `profiles.role` says; everyone else, a guest included, is a seeker). The
-- plan is the highest-ranked one with a running period, else the free plan.
create or replace function public._effective_plan(p_user uuid)
returns public.subscription_plans
language sql
stable
security definer
set search_path = public
as $$
  select p.*
    from public.subscription_plans p
   where p.audience = case
           when (select pr.role from public.profiles pr where pr.id = p_user) = 'employer'
             then 'employer'
           else 'seeker'
         end
     and (p.rank = 0 or exists (
           select 1
             from public.subscriptions s
            where s.user_id = p_user
              and s.plan_code = p.code
              and s.cancelled_at is null
              and s.starts_at <= now()
              and s.ends_at > now()))
   order by p.rank desc
   limit 1;
$$;

revoke all on function public._effective_plan(uuid) from public, anon, authenticated;

-- Server-side check for any user. While subscriptions are switched off
-- nothing is gated, so every check passes.
create or replace function public.user_has_entitlement(p_user uuid, p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not public.subscriptions_enabled() then true
    else coalesce((
      select case jsonb_typeof(e.v -> p_key)
               when 'boolean' then (e.v ->> p_key)::boolean
               when 'number'  then (e.v ->> p_key)::numeric <> 0
               else false
             end
        from (select (public._effective_plan(p_user)).entitlements as v) e
    ), false)
  end;
$$;

revoke all on function public.user_has_entitlement(uuid, text) from public, anon, authenticated;

-- What both clients ask: "may the person in front of me do this?"
create or replace function public.has_entitlement(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.user_has_entitlement(auth.uid(), p_key);
$$;

revoke all on function public.has_entitlement(text) from public;
grant execute on function public.has_entitlement(text) to anon, authenticated;

-- A monthly limit of the caller's plan: null = no limit (unlimited plan, or
-- subscriptions switched off), 0 = not included.
create or replace function public.entitlement_limit(p_key text)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not public.subscriptions_enabled() then null
    else (
      select case
               when jsonb_typeof(e.v -> p_key) is distinct from 'number' then 0
               when (e.v ->> p_key)::numeric < 0 then null
               else (e.v ->> p_key)::numeric::int
             end
        from (select (public._effective_plan(auth.uid())).entitlements as v) e
    )
  end;
$$;

revoke all on function public.entitlement_limit(text) from public;
grant execute on function public.entitlement_limit(text) to anon, authenticated;

-- The caller's plan card: which plan, what it gives, until when. `ends_at` is
-- the end of everything already paid for on that plan (a renewal bought early
-- is queued after the running period), null on the free plan.
create or replace function public.my_subscription()
returns table (
  plan_code    text,
  audience     text,
  rank         int,
  name         text,
  entitlements jsonb,
  ends_at      timestamptz,
  enabled      boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select p.code, p.audience, p.rank, p.name, p.entitlements,
         (select max(s.ends_at)
            from public.subscriptions s
           where s.user_id = auth.uid()
             and s.plan_code = p.code
             and s.cancelled_at is null
             and s.ends_at > now()),
         public.subscriptions_enabled()
    from public._effective_plan(auth.uid()) p
   where auth.uid() is not null;
$$;

revoke all on function public.my_subscription() from public, anon;
grant execute on function public.my_subscription() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Opening a period (internal)
-- ---------------------------------------------------------------------------
-- A new period starts when the user's cover at that rank or above runs out:
--   * renewing the same plan extends it;
--   * buying a higher plan starts now (the lower one keeps running underneath
--     and takes over again if it outlasts the higher one);
--   * buying a lower plan while a higher one runs is queued after it.
create or replace function public._grant_subscription(
  p_user       uuid,
  p_plan_code  text,
  p_source     text,
  p_order_id   uuid default null,
  p_days       int  default null,
  p_granted_by uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_audience text;
  v_rank     int;
  v_days     int;
  v_start    timestamptz;
  v_id       uuid;
begin
  select p.audience, p.rank, coalesce(p_days, p.duration_days)
    into v_audience, v_rank, v_days
    from public.subscription_plans p
   where p.code = p_plan_code;
  if v_audience is null or v_rank = 0 then
    raise exception 'unknown_plan';
  end if;
  if v_days is null or v_days < 1 or v_days > 366 then
    raise exception 'invalid_duration';
  end if;

  perform pg_advisory_xact_lock(hashtext('subscription:' || p_user::text));

  select greatest(now(), coalesce(max(s.ends_at), now()))
    into v_start
    from public.subscriptions s
    join public.subscription_plans p on p.code = s.plan_code
   where s.user_id = p_user
     and s.cancelled_at is null
     and s.ends_at > now()
     and p.audience = v_audience
     and p.rank >= v_rank;

  insert into public.subscriptions
    (user_id, plan_code, starts_at, ends_at, source, order_id, granted_by)
  values
    (p_user, p_plan_code, v_start, v_start + make_interval(days => v_days),
     p_source, p_order_id, p_granted_by)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public._grant_subscription(uuid, text, text, uuid, int, uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. The client's one call to start a purchase
-- ---------------------------------------------------------------------------
-- Mirrors create_topup_order (0085/0095): the caller names a plan, the price
-- comes from the catalog, and the returned id is what the checkout URL is
-- built from. A person has at most one open order: asking again for the same
-- plan at the same price returns the same row (five taps on "Pay" settle one
-- order), and asking for another plan retires the previous one unless a
-- gateway is already holding it.
create or replace function public.create_subscription_order(p_plan_code text)
returns table (order_id uuid, amount_uzs numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_audience text;
  v_price    numeric;
  v_role     text;
  v_order    uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.subscriptions_enabled() then
    raise exception 'subscriptions_disabled';
  end if;

  select p.audience, p.price_uzs
    into v_audience, v_price
    from public.subscription_plans p
   where p.code = p_plan_code
     and p.is_active
     and p.rank > 0;
  if v_audience is null then
    raise exception 'unknown_plan';
  end if;

  select pr.role into v_role from public.profiles pr where pr.id = v_uid;
  if (coalesce(v_role, 'job_seeker') = 'employer') <> (v_audience = 'employer') then
    raise exception 'wrong_audience';
  end if;

  perform pg_advisory_xact_lock(hashtext('subscription:' || v_uid::text));

  select o.id into v_order
    from public.subscription_orders o
   where o.user_id = v_uid
     and o.plan_code = p_plan_code
     and o.status = 'pending'
     and o.amount_uzs = v_price
   order by o.created_at desc
   limit 1;

  -- Retire every other open order of this person that no gateway has started
  -- on (state 1 = created, 2 = performed), so an old quote cannot be paid
  -- after the person changed their mind or the price changed.
  update public.subscription_orders o
     set status = 'cancelled'
   where o.user_id = v_uid
     and o.status = 'pending'
     and o.id is distinct from v_order
     and not exists (
       select 1 from public.payment_transactions pt
        where pt.order_id = o.id and pt.state in (1, 2));

  if v_order is null then
    insert into public.subscription_orders (user_id, plan_code, amount_uzs)
    values (v_uid, p_plan_code, v_price)
    returning id into v_order;
  end if;

  order_id := v_order;
  amount_uzs := v_price;
  return next;
end;
$$;

revoke all on function public.create_subscription_order(text) from public, anon;
grant execute on function public.create_subscription_order(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Paying from the Hamyon (employers)
-- ---------------------------------------------------------------------------
-- An employer already holds a balance for promotions (0043/0095); the same
-- money buys the plan in one call, with the wallet's own lock so two taps
-- cannot spend the balance twice. Returns when the plan now runs out.
create or replace function public.buy_subscription(p_plan_code text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid        uuid := auth.uid();
  v_company    uuid;
  v_blocked_at timestamptz;
  v_audience   text;
  v_price      numeric;
  v_balance    numeric;
  v_order      uuid;
  v_sub        uuid;
  v_ends       timestamptz;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.subscriptions_enabled() then
    raise exception 'subscriptions_disabled';
  end if;

  select p.audience, p.price_uzs
    into v_audience, v_price
    from public.subscription_plans p
   where p.code = p_plan_code
     and p.is_active
     and p.rank > 0;
  if v_audience is null then
    raise exception 'unknown_plan';
  end if;
  if v_audience <> 'employer'
     or (select pr.role from public.profiles pr where pr.id = v_uid)
          is distinct from 'employer' then
    raise exception 'wrong_audience';
  end if;

  select c.id, c.blocked_at into v_company, v_blocked_at
    from public.companies c
   where c.owner_id = v_uid
   order by c.created_at
   limit 1;
  if v_company is null then
    raise exception 'not_owner';
  end if;
  if v_blocked_at is not null then
    raise exception 'company_blocked';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_company::text));

  select coalesce(sum(t.amount_uzs), 0)
    into v_balance
    from public.wallet_transactions t
   where t.company_id = v_company
     and t.status = 'completed';
  if v_balance - v_price < 0 then
    raise exception 'insufficient_funds';
  end if;

  insert into public.wallet_transactions
    (company_id, kind, amount_uzs, status, description, created_by, completed_at)
  values
    (v_company, 'spend', -v_price, 'completed',
     'Obuna: ' || p_plan_code, v_uid, now());

  insert into public.subscription_orders
    (user_id, plan_code, amount_uzs, status, external_ref, paid_at)
  values
    (v_uid, p_plan_code, v_price, 'paid', 'wallet', now())
  returning id into v_order;

  v_sub := public._grant_subscription(v_uid, p_plan_code, 'wallet', v_order);
  select s.ends_at into v_ends from public.subscriptions s where s.id = v_sub;
  return v_ends;
end;
$$;

revoke all on function public.buy_subscription(text) from public, anon;
grant execute on function public.buy_subscription(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Gateways: a third order kind
-- ---------------------------------------------------------------------------
alter table public.payment_transactions
  drop constraint if exists payment_transactions_order_kind_check;
alter table public.payment_transactions
  add constraint payment_transactions_order_kind_check
  check (order_kind in ('promotion', 'topup', 'subscription'));

comment on column public.payment_transactions.order_kind is
  'Which table order_id points at: promotion_orders, a wallet_transactions top-up, or subscription_orders.';

-- Same contract as 0095; the subscription branch answers with the order's own
-- stamped amount and its buyer as `owner_id` (rahmat-invoice re-checks it).
create or replace function public.gateway_order(p_order_id uuid)
returns table (
  order_id   uuid,
  kind       text,
  amount_uzs numeric,
  status     text,
  owner_id   uuid
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
    select o.id,
           'promotion'::text,
           coalesce(nullif(o.amount_uzs, 0), p.price_uzs),
           o.status,
           c.owner_id
      from public.promotion_orders o
      join public.companies c on c.id = o.company_id
      left join public.promotion_products p on p.code = o.product_code
     where o.id = p_order_id;
  if found then return; end if;

  return query
    select s.id,
           'subscription'::text,
           s.amount_uzs,
           s.status,
           s.user_id
      from public.subscription_orders s
     where s.id = p_order_id;
  if found then return; end if;

  return query
    select t.id,
           'topup'::text,
           t.amount_uzs,
           case t.status
             when 'completed' then 'paid'
             when 'cancelled' then 'cancelled'
             else 'pending'
           end,
           c.owner_id
      from public.wallet_transactions t
      join public.companies c on c.id = t.company_id
     where t.id = p_order_id
       and t.kind = 'topup';
end;
$$;

revoke all on function public.gateway_order(uuid) from public, anon, authenticated;
grant execute on function public.gateway_order(uuid) to service_role;

-- Branches A (promotion) and C (top-up) are 0095's, unchanged. Branch B is
-- new and follows the same rules: `paid` only from pending and only when the
-- recorded gateway amount covers the order; `cancelled` only before any
-- performed transaction; `refunded` only from paid. Settling `paid` opens the
-- period; a refund closes it.
create or replace function public.gateway_settle_order(
  p_order_id     uuid,
  p_status       text,
  p_external_ref text default null
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_changed      int := 0;
  v_company      uuid;
  v_user         uuid;
  v_plan         text;
  v_amount       numeric;
  v_status       text;
  v_existing_ref text;
  v_txn_amount   numeric;
  v_balance      numeric;
begin
  if p_status not in ('paid', 'cancelled', 'refunded') then
    raise exception 'invalid status';
  end if;

  -- ── A) promotion_orders ──────────────────────────────────────────────────
  select o.company_id,
         coalesce(nullif(o.amount_uzs, 0), p.price_uzs),
         o.status,
         o.external_ref
    into v_company, v_amount, v_status, v_existing_ref
    from public.promotion_orders o
    left join public.promotion_products p on p.code = o.product_code
   where o.id = p_order_id
     for update of o;

  if v_company is not null then
    if p_status = 'paid' then
      if v_status <> 'pending' then
        return false;
      end if;
      if p_external_ref is not null then
        select pt.amount_uzs
          into v_txn_amount
          from public.payment_transactions pt
         where pt.order_id = p_order_id
           and (pt.id::text = p_external_ref or pt.provider_txn_id = p_external_ref)
         limit 1;
        if v_txn_amount is not null and v_amount is not null and v_txn_amount < v_amount then
          raise exception 'amount_mismatch';
        end if;
      end if;
      update public.promotion_orders
         set status       = 'paid',
             paid_at      = now(),
             external_ref = coalesce(p_external_ref, external_ref)
       where id = p_order_id
         and status = 'pending';
      get diagnostics v_changed = row_count;
      return v_changed > 0;
    end if;

    if p_status = 'cancelled' then
      -- Pre-payment cancellation MUST NEVER touch an already-paid order or an
      -- order that has any performed (state = 2) gateway transaction.
      if v_status <> 'pending' then
        return false;
      end if;
      if exists (
        select 1
          from public.payment_transactions pt
         where pt.order_id = p_order_id
           and pt.state = 2
      ) then
        return false;
      end if;
      update public.promotion_orders
         set status       = 'cancelled',
             external_ref = coalesce(p_external_ref, external_ref)
       where id = p_order_id
         and status = 'pending';
      get diagnostics v_changed = row_count;
      return v_changed > 0;
    end if;

    -- p_status = 'refunded' (cancel-after-perform)
    if v_status <> 'paid' then
      return false;
    end if;
    if v_existing_ref is not null
       and p_external_ref is not null
       and v_existing_ref <> p_external_ref then
      return false;
    end if;
    update public.promotion_orders
       set status       = 'refunded',
           external_ref = coalesce(p_external_ref, external_ref)
     where id = p_order_id
       and status = 'paid';
    get diagnostics v_changed = row_count;
    return v_changed > 0;
  end if;

  -- ── B) subscription_orders ───────────────────────────────────────────────
  select o.user_id, o.plan_code, o.amount_uzs, o.status, o.external_ref
    into v_user, v_plan, v_amount, v_status, v_existing_ref
    from public.subscription_orders o
   where o.id = p_order_id
     for update;

  if v_user is not null then
    if p_status = 'paid' then
      if v_status <> 'pending' then
        return false;
      end if;
      if p_external_ref is not null then
        select pt.amount_uzs
          into v_txn_amount
          from public.payment_transactions pt
         where pt.order_id = p_order_id
           and (pt.id::text = p_external_ref or pt.provider_txn_id = p_external_ref)
         limit 1;
        if v_txn_amount is not null and v_txn_amount < v_amount then
          raise exception 'amount_mismatch';
        end if;
      end if;
      update public.subscription_orders
         set status       = 'paid',
             paid_at      = now(),
             external_ref = coalesce(p_external_ref, external_ref)
       where id = p_order_id
         and status = 'pending';
      get diagnostics v_changed = row_count;
      if v_changed > 0 then
        perform public._grant_subscription(v_user, v_plan, 'gateway', p_order_id);
      end if;
      return v_changed > 0;
    end if;

    if p_status = 'cancelled' then
      if v_status <> 'pending' then
        return false;
      end if;
      if exists (
        select 1
          from public.payment_transactions pt
         where pt.order_id = p_order_id
           and pt.state = 2
      ) then
        return false;
      end if;
      update public.subscription_orders
         set status       = 'cancelled',
             external_ref = coalesce(p_external_ref, external_ref)
       where id = p_order_id
         and status = 'pending';
      get diagnostics v_changed = row_count;
      return v_changed > 0;
    end if;

    -- p_status = 'refunded': the money goes back, so the period it bought ends.
    if v_status <> 'paid' then
      return false;
    end if;
    if v_existing_ref is not null
       and p_external_ref is not null
       and v_existing_ref <> p_external_ref then
      return false;
    end if;
    update public.subscription_orders
       set status       = 'refunded',
           external_ref = coalesce(p_external_ref, external_ref)
     where id = p_order_id
       and status = 'paid';
    get diagnostics v_changed = row_count;
    if v_changed > 0 then
      update public.subscriptions
         set cancelled_at = now()
       where order_id = p_order_id
         and cancelled_at is null;
    end if;
    return v_changed > 0;
  end if;

  -- ── C) wallet_transactions (kind = 'topup') ──────────────────────────────
  select t.company_id, t.amount_uzs, t.status, t.external_ref
    into v_company, v_amount, v_status, v_existing_ref
    from public.wallet_transactions t
   where t.id = p_order_id
     and t.kind = 'topup'
     for update;

  if v_company is null then
    return false;
  end if;

  if p_status = 'paid' then
    if v_status <> 'pending' then
      return false;
    end if;
    if p_external_ref is not null then
      select pt.amount_uzs
        into v_txn_amount
        from public.payment_transactions pt
       where pt.order_id = p_order_id
         and (pt.id::text = p_external_ref or pt.provider_txn_id = p_external_ref)
       limit 1;
      if v_txn_amount is not null and v_txn_amount < v_amount then
        raise exception 'amount_mismatch';
      end if;
    end if;
    update public.wallet_transactions
       set status       = 'completed',
           completed_at = now(),
           external_ref = coalesce(p_external_ref, external_ref)
     where id = p_order_id
       and status = 'pending';
    get diagnostics v_changed = row_count;
    return v_changed > 0;
  end if;

  if p_status = 'cancelled' then
    -- Pre-payment cancellation MUST ONLY cancel a still-pending top-up with no
    -- performed gateway transaction; NEVER reverse a completed wallet credit!
    if v_status <> 'pending' then
      return false;
    end if;
    if exists (
      select 1
        from public.payment_transactions pt
       where pt.order_id = p_order_id
         and pt.state = 2
    ) then
      return false;
    end if;
    update public.wallet_transactions
       set status = 'cancelled'
     where id = p_order_id
       and status = 'pending';
    get diagnostics v_changed = row_count;
    return v_changed > 0;
  end if;

  -- p_status = 'refunded' (cancel-after-perform, Payme state -2)
  if v_status = 'completed' then
    if v_existing_ref is not null
       and p_external_ref is not null
       and v_existing_ref <> p_external_ref then
      return false;
    end if;
    perform pg_advisory_xact_lock(hashtext(v_company::text));
    select coalesce(sum(amount_uzs), 0)
      into v_balance
      from public.wallet_transactions
     where company_id = v_company
       and status = 'completed';
    if v_balance - v_amount < 0 then
      raise warning 'topup % cancelled after spend; needs a manual refund', p_order_id;
      return false;
    end if;
    update public.wallet_transactions
       set status = 'cancelled'
     where id = p_order_id
       and status = 'completed';
    get diagnostics v_changed = row_count;
    return v_changed > 0;
  end if;

  return false;
end;
$$;

revoke all on function public.gateway_settle_order(uuid, text, text) from public, anon, authenticated;
grant execute on function public.gateway_settle_order(uuid, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 9. Early access to premium vacancies
-- ---------------------------------------------------------------------------
-- Until when a vacancy is open to subscribers only; null when it is open to
-- everyone (not premium, the window has passed, or subscriptions are off).
-- One definition, used by the feed view, by the phone redaction and by the
-- application guard, so the three can never disagree.
--
-- Premium means either:
--   * pay above the threshold, compared as a monthly figure. The top of the
--     range counts ("5–7 mln" is a 7 mln vacancy; "up to 5 mln" stays free).
--     Yearly pay is divided by 12 and USD converted at the admin's rate; pay
--     by the hour, day, week, shift or task has no honest monthly equivalent
--     and is never premium on pay alone;
--   * the company's owner is on a plan with `premium_employer`.
--
-- It takes the row's values rather than a job id so the view does not read
-- `jobs` a second time per row. The time check comes first: for almost every
-- vacancy the window is long over and nothing else is looked up.
create or replace function public.job_early_access_until(
  p_posted_at     timestamptz,
  p_salary_min    numeric,
  p_salary_max    numeric,
  p_currency      text,
  p_salary_period text,
  p_company_id    uuid
) returns timestamptz
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_until   timestamptz;
  v_pay     numeric := coalesce(p_salary_max, p_salary_min);
  v_monthly numeric;
begin
  if p_posted_at is null or not public.subscriptions_enabled() then
    return null;
  end if;
  v_until := p_posted_at
    + make_interval(secs => 3600 * public._subscription_setting('early_access_hours', 48));
  if v_until <= now() then
    return null;
  end if;

  if v_pay is not null and coalesce(p_salary_period, 'month') in ('month', 'year') then
    v_monthly := v_pay
      * case when p_currency = 'USD'
             then public._subscription_setting('usd_uzs', 12500) else 1 end
      / case when p_salary_period = 'year' then 12 else 1 end;
    if v_monthly > public._subscription_setting('premium_salary_uzs', 5000000) then
      return v_until;
    end if;
  end if;

  if exists (
    select 1
      from public.companies c
     where c.id = p_company_id
       and public.user_has_entitlement(c.owner_id, 'premium_employer')
  ) then
    return v_until;
  end if;
  return null;
end;
$$;

revoke all on function public.job_early_access_until(
  timestamptz, numeric, numeric, text, text, uuid) from public;
grant execute on function public.job_early_access_until(
  timestamptz, numeric, numeric, text, text, uuid) to anon, authenticated, service_role;

-- The guard. It sits beside validate_application_insert (0088), which has
-- already rejected a forged applicant and an unavailable vacancy by the time
-- this fires (BEFORE triggers run in name order, and this name sorts after
-- trg_validate_application_insert).
create or replace function public.guard_application_early_access()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_until timestamptz;
begin
  if not public.subscriptions_enabled() then
    return new;
  end if;
  select public.job_early_access_until(
           j.posted_at, j.salary_min, j.salary_max, j.currency, j.salary_period,
           j.company_id)
    into v_until
    from public.jobs j
   where j.id = new.job_id;
  if v_until is not null
     and not public.user_has_entitlement(new.applicant_id, 'early_access') then
    raise exception using
      errcode = 'P0001',
      message = 'early_access_required',
      detail  = to_char(v_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  end if;
  return new;
end;
$$;

revoke all on function public.guard_application_early_access() from public, anon, authenticated;

drop trigger if exists trg_validate_early_access on public.applications;
create trigger trg_validate_early_access before insert on public.applications
  for each row execute function public.guard_application_early_access();

-- job_feed: one appended column, and the phone follows the same window.
-- `create or replace view` is enough (and keeps recommended_jobs(), which
-- returns this row type, in place) because columns are only appended; the
-- list before `early_access_until` is 0060's, unchanged in name, type and
-- order.
--   early_access_until  non-null while only subscribers may apply. Both
--                       clients render the lock and the countdown from it.
--   contact_phone       as before hidden unless the employer shows it, and now
--                       also hidden during early access from a viewer without
--                       the entitlement (the poster always sees their own).
-- The two scalar sub-selects are evaluated once per query, not per row.
create or replace view public.job_feed
  with (security_invoker = true) as
  select
    j.id,
    j.company_id,
    j.posted_by,
    j.title,
    j.description,
    j.responsibilities,
    j.requirements,
    j.benefits,
    j.category_id,
    j.job_type,
    j.experience_level,
    j.working_model,
    j.location,
    j.country,
    j.city,
    j.lat,
    j.lng,
    j.salary_min,
    j.salary_max,
    j.currency,
    j.salary_period,
    j.skills_required,
    j.status,
    j.applicants_count,
    j.views_count,
    j.posted_at,
    j.expires_at,
    j.created_at,
    j.updated_at,
    j.boosted_until,
    j.boost_kind,
    j.payout_frequency,
    j.address_text,
    j.schedule_pattern,
    j.hours_per_day,
    j.night_shift,
    j.formalization,
    j.screening_questions,
    j.women_friendly,
    j.driver_licenses,
    j.languages,
    j.salary_gross,
    j.require_cover_letter,
    j.disability_friendly,
    j.allow_incomplete_resume,
    j.show_phone_on_listing,
    case
      when j.show_phone_on_listing
       and (ea.until is null
            or j.posted_by = auth.uid()
            or (select public.has_entitlement('early_access')))
      then j.contact_phone
    end as contact_phone,
    j.publish_at,
    j.region,
    j.district,
    j.age_min,
    j.age_max,
    j.preferred_gender,
    j.start_availability,
    j.salary_display,
    j.education_required,
    j.work_hours,
    j.blocked_at,
    j.blocked_by,
    j.blocked_reason,
    (j.boosted_until is not null and j.boosted_until > now()) as boost_active,
    c.name        as company_name,
    c.logo_url    as company_logo_url,
    c.is_verified as company_is_verified,
    cat.name      as category_name,
    ea.until      as early_access_until
  from public.jobs j
  join public.companies c on c.id = j.company_id
  left join public.job_categories cat on cat.id = j.category_id
  cross join lateral (
    select case
             when (select public.subscriptions_enabled())
             then public.job_early_access_until(
                    j.posted_at, j.salary_min, j.salary_max, j.currency,
                    j.salary_period, j.company_id)
           end as until
  ) ea
  where (j.expires_at is null or j.expires_at > now())
    and j.blocked_at is null
    and c.blocked_at is null;

-- ---------------------------------------------------------------------------
-- 10. Admin
-- ---------------------------------------------------------------------------
-- Retune a plan from the panel: price, on/off, what it gives, how long it
-- lasts. Null leaves a field as it is. The free plan keeps price 0 and stays
-- on (the table's own checks refuse anything else); its limits can be edited.
create or replace function public.admin_set_plan(
  p_code          text,
  p_price_uzs     numeric default null,
  p_is_active     boolean default null,
  p_entitlements  jsonb   default null,
  p_duration_days int     default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_entitlements is not null and jsonb_typeof(p_entitlements) <> 'object' then
    raise exception 'entitlements must be an object';
  end if;

  update public.subscription_plans
     set price_uzs     = coalesce(p_price_uzs, price_uzs),
         is_active     = coalesce(p_is_active, is_active),
         entitlements  = coalesce(p_entitlements, entitlements),
         duration_days = coalesce(p_duration_days, duration_days),
         updated_at    = now()
   where code = p_code;
  if not found then raise exception 'plan not found'; end if;

  perform public.admin_audit(
    'subscription.set_plan', 'subscription_plans', p_code,
    jsonb_strip_nulls(jsonb_build_object(
      'price_uzs', p_price_uzs, 'is_active', p_is_active,
      'entitlements', p_entitlements, 'duration_days', p_duration_days)));
end;
$$;

revoke all on function public.admin_set_plan(text, numeric, boolean, jsonb, int) from public, anon;
grant execute on function public.admin_set_plan(text, numeric, boolean, jsonb, int) to authenticated;

-- Give a plan without a payment: a trial, a partner, a support gesture. The
-- reason is required so the audit row is never empty.
create or replace function public.admin_grant_subscription(
  p_user      uuid,
  p_plan_code text,
  p_days      int  default null,
  p_reason    text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'reason is required'; end if;
  if not exists (select 1 from public.profiles pr where pr.id = p_user) then
    raise exception 'user not found';
  end if;

  v_id := public._grant_subscription(p_user, p_plan_code, 'admin', null, p_days, auth.uid());

  perform public.admin_audit(
    'subscription.grant', 'subscriptions', v_id::text,
    jsonb_strip_nulls(jsonb_build_object(
      'user_id', p_user, 'plan_code', p_plan_code, 'days', p_days,
      'reason', btrim(p_reason))));
  return v_id;
end;
$$;

revoke all on function public.admin_grant_subscription(uuid, text, int, text) from public, anon;
grant execute on function public.admin_grant_subscription(uuid, text, int, text) to authenticated;

-- End a period now (abuse, a mistaken grant). Money is not moved here: a
-- gateway refund arrives through gateway_settle_order, a wallet one through
-- admin_credit_wallet.
create or replace function public.admin_revoke_subscription(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'reason is required'; end if;

  update public.subscriptions
     set cancelled_at = now()
   where id = p_id
     and cancelled_at is null;
  if not found then raise exception 'subscription not found'; end if;

  perform public.admin_audit(
    'subscription.revoke', 'subscriptions', p_id::text,
    jsonb_build_object('reason', btrim(p_reason)));
end;
$$;

revoke all on function public.admin_revoke_subscription(uuid, text) from public, anon;
grant execute on function public.admin_revoke_subscription(uuid, text) to authenticated;
