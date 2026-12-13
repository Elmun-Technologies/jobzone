-- 0114_subscription_trial_and_promo.sql
--
-- Two ways into a paid plan beside paying full price, both decided by the
-- product owner for the subscription launch (0109):
--
--   1. A free trial. A plan may carry `trial_days` (seeker Start: 7). A
--      person who has never had any subscription period may start it once,
--      with no payment; it is an ordinary period with source 'trial', so
--      every entitlement check already sees it.
--   2. Promo codes. The admin issues a code with a percentage off (1–99, so
--      an order always has something left to charge — a full gift is
--      admin_grant_subscription), optionally limited to one audience or one
--      plan, a number of uses and an end date. The code is applied when the
--      order is made: the order stores the discounted price, which is what
--      the gateways charge (gateway_order reads `amount_uzs`), and the code
--      it used. A use is counted when an order with that code is paid, and a
--      person can use a code once.
--
-- Payment rails do not change: Payme, Click and card (Rahmat/Multicard)
-- settle through gateway_settle_order (0109) as before; the Hamyon path
-- (buy_subscription) takes the code too.
--
-- Everything still sits behind platform_settings['subscriptions'].enabled.

-- ---------------------------------------------------------------------------
-- 1. Trial
-- ---------------------------------------------------------------------------
alter table public.subscription_plans
  add column if not exists trial_days int not null default 0;
alter table public.subscription_plans
  drop constraint if exists subscription_plans_trial_days_check;
alter table public.subscription_plans
  add constraint subscription_plans_trial_days_check
  check (trial_days between 0 and 30 and (rank > 0 or trial_days = 0));

update public.subscription_plans set trial_days = 7 where code = 'seeker_start';

alter table public.subscriptions
  drop constraint if exists subscriptions_source_check;
alter table public.subscriptions
  add constraint subscriptions_source_check
  check (source in ('gateway', 'wallet', 'admin', 'trial'));

-- Whether the caller may still start a trial: only someone who has never had
-- a subscription period of any kind (paid, granted or trial).
create or replace function public.my_trial_available()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and not exists (select 1 from public.subscriptions s where s.user_id = auth.uid());
$$;

revoke all on function public.my_trial_available() from public, anon;
grant execute on function public.my_trial_available() to authenticated;

-- Start a plan's trial. Returns when it ends.
create or replace function public.start_subscription_trial(p_plan_code text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_audience text;
  v_days     int;
  v_role     text;
  v_sub      uuid;
  v_ends     timestamptz;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.subscriptions_enabled() then
    raise exception 'subscriptions_disabled';
  end if;

  select p.audience, p.trial_days
    into v_audience, v_days
    from public.subscription_plans p
   where p.code = p_plan_code
     and p.is_active
     and p.rank > 0;
  if v_audience is null then
    raise exception 'unknown_plan';
  end if;
  if v_days < 1 then
    raise exception 'no_trial';
  end if;

  select pr.role into v_role from public.profiles pr where pr.id = v_uid;
  if (coalesce(v_role, 'job_seeker') = 'employer') <> (v_audience = 'employer') then
    raise exception 'wrong_audience';
  end if;

  -- The same lock _grant_subscription takes, held before the check so two
  -- taps cannot both find "never had one".
  perform pg_advisory_xact_lock(hashtext('subscription:' || v_uid::text));
  if exists (select 1 from public.subscriptions s where s.user_id = v_uid) then
    raise exception 'trial_used';
  end if;

  v_sub := public._grant_subscription(v_uid, p_plan_code, 'trial', null, v_days);
  select s.ends_at into v_ends from public.subscriptions s where s.id = v_sub;
  return v_ends;
end;
$$;

revoke all on function public.start_subscription_trial(text) from public, anon;
grant execute on function public.start_subscription_trial(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Promo codes
-- ---------------------------------------------------------------------------
create table if not exists public.promo_codes (
  code            text primary key check (code ~ '^[A-Z0-9_-]{3,32}$'),
  percent_off     int  not null check (percent_off between 1 and 99),
  -- null = both audiences / every paid plan.
  audience        text check (audience in ('seeker', 'employer')),
  plan_code       text references public.subscription_plans(code),
  -- null = no limit on paid uses.
  max_redemptions int check (max_redemptions > 0),
  valid_until     timestamptz,
  is_active       boolean not null default true,
  note            text,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table public.promo_codes enable row level security;

-- Codes are not a public list: only the admin reads them (the panel's
-- service-role reader bypasses RLS; this policy covers its degraded mode).
drop policy if exists "promo_codes readable by admin" on public.promo_codes;
create policy "promo_codes readable by admin"
  on public.promo_codes for select to authenticated
  using (public.is_admin());
revoke all on public.promo_codes from anon;
revoke insert, update, delete, truncate on public.promo_codes from authenticated;

alter table public.subscription_orders
  add column if not exists promo_code text references public.promo_codes(code);
-- The catalog price before the code, kept so the receipt can show the saving.
alter table public.subscription_orders
  add column if not exists list_price_uzs numeric;

create index if not exists subscription_orders_promo_idx
  on public.subscription_orders (promo_code) where promo_code is not null;

-- The price of a plan for this person with this code, or an error naming why
-- the code does not apply. Internal: the RPCs below call it.
create or replace function public._promo_price(
  p_user      uuid,
  p_plan_code text,
  p_code      text
) returns table (code text, percent_off int, list_price numeric, amount numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_code  text := upper(btrim(coalesce(p_code, '')));
  v_promo public.promo_codes;
  v_plan  public.subscription_plans;
  v_used  bigint;
begin
  select * into v_plan
    from public.subscription_plans p
   where p.code = p_plan_code and p.is_active and p.rank > 0;
  if v_plan.code is null then
    raise exception 'unknown_plan';
  end if;

  if v_code = '' then
    code := null; percent_off := 0;
    list_price := v_plan.price_uzs; amount := v_plan.price_uzs;
    return next;
    return;
  end if;

  select * into v_promo from public.promo_codes pc where pc.code = v_code;
  if v_promo.code is null or not v_promo.is_active then
    raise exception 'promo_invalid';
  end if;
  if v_promo.valid_until is not null and v_promo.valid_until <= now() then
    raise exception 'promo_expired';
  end if;
  if (v_promo.audience is not null and v_promo.audience <> v_plan.audience)
     or (v_promo.plan_code is not null and v_promo.plan_code <> v_plan.code) then
    raise exception 'promo_not_for_plan';
  end if;
  if exists (
    select 1 from public.subscription_orders o
     where o.user_id = p_user and o.promo_code = v_code and o.status = 'paid') then
    raise exception 'promo_already_used';
  end if;
  if v_promo.max_redemptions is not null then
    select count(*) into v_used
      from public.subscription_orders o
     where o.promo_code = v_code and o.status = 'paid';
    if v_used >= v_promo.max_redemptions then
      raise exception 'promo_used_up';
    end if;
  end if;

  code := v_code;
  percent_off := v_promo.percent_off;
  list_price := v_plan.price_uzs;
  amount := greatest(1, round(v_plan.price_uzs * (100 - v_promo.percent_off) / 100.0));
  return next;
end;
$$;

revoke all on function public._promo_price(uuid, text, text) from public, anon, authenticated;

-- What the checkout asks before paying: does this code work for this plan,
-- and what will it cost.
create or replace function public.check_promo_code(p_plan_code text, p_code text)
returns table (code text, percent_off int, list_price_uzs numeric, amount_uzs numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if not public.subscriptions_enabled() then
    raise exception 'subscriptions_disabled';
  end if;
  return query
    select pp.code, pp.percent_off, pp.list_price, pp.amount
      from public._promo_price(auth.uid(), p_plan_code, p_code) pp;
end;
$$;

revoke all on function public.check_promo_code(text, text) from public, anon;
grant execute on function public.check_promo_code(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. The purchase calls take the code
-- ---------------------------------------------------------------------------
-- Same contract as 0109 plus an optional code. The one-argument versions are
-- dropped so a call with only the plan resolves to these.
drop function if exists public.create_subscription_order(text);

create or replace function public.create_subscription_order(
  p_plan_code  text,
  p_promo_code text default null
)
returns table (order_id uuid, amount_uzs numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_audience text;
  v_role     text;
  v_code     text;
  v_list     numeric;
  v_price    numeric;
  v_order    uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.subscriptions_enabled() then
    raise exception 'subscriptions_disabled';
  end if;

  select p.audience into v_audience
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

  select pp.code, pp.list_price, pp.amount
    into v_code, v_list, v_price
    from public._promo_price(v_uid, p_plan_code, p_promo_code) pp;

  select o.id into v_order
    from public.subscription_orders o
   where o.user_id = v_uid
     and o.plan_code = p_plan_code
     and o.status = 'pending'
     and o.amount_uzs = v_price
     and o.promo_code is not distinct from v_code
   order by o.created_at desc
   limit 1;

  -- Retire every other open order no gateway has started on (0109).
  update public.subscription_orders o
     set status = 'cancelled'
   where o.user_id = v_uid
     and o.status = 'pending'
     and o.id is distinct from v_order
     and not exists (
       select 1 from public.payment_transactions pt
        where pt.order_id = o.id and pt.state in (1, 2));

  if v_order is null then
    insert into public.subscription_orders
      (user_id, plan_code, amount_uzs, promo_code, list_price_uzs)
    values (v_uid, p_plan_code, v_price, v_code, v_list)
    returning id into v_order;
  end if;

  order_id := v_order;
  amount_uzs := v_price;
  return next;
end;
$$;

revoke all on function public.create_subscription_order(text, text) from public, anon;
grant execute on function public.create_subscription_order(text, text) to authenticated;

drop function if exists public.buy_subscription(text);

create or replace function public.buy_subscription(
  p_plan_code  text,
  p_promo_code text default null
)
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
  v_code       text;
  v_list       numeric;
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

  select p.audience into v_audience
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
  perform pg_advisory_xact_lock(hashtext('subscription:' || v_uid::text));

  select pp.code, pp.list_price, pp.amount
    into v_code, v_list, v_price
    from public._promo_price(v_uid, p_plan_code, p_promo_code) pp;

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
    (user_id, plan_code, amount_uzs, status, external_ref, paid_at,
     promo_code, list_price_uzs)
  values
    (v_uid, p_plan_code, v_price, 'paid', 'wallet', now(), v_code, v_list)
  returning id into v_order;

  v_sub := public._grant_subscription(v_uid, p_plan_code, 'wallet', v_order);
  select s.ends_at into v_ends from public.subscriptions s where s.id = v_sub;
  return v_ends;
end;
$$;

revoke all on function public.buy_subscription(text, text) from public, anon;
grant execute on function public.buy_subscription(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Admin
-- ---------------------------------------------------------------------------
-- admin_set_plan gains the trial length; the old signature is replaced.
drop function if exists public.admin_set_plan(text, numeric, boolean, jsonb, int);

create or replace function public.admin_set_plan(
  p_code          text,
  p_price_uzs     numeric default null,
  p_is_active     boolean default null,
  p_entitlements  jsonb   default null,
  p_duration_days int     default null,
  p_trial_days    int     default null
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
         trial_days    = coalesce(p_trial_days, trial_days),
         updated_at    = now()
   where code = p_code;
  if not found then raise exception 'plan not found'; end if;

  perform public.admin_audit(
    'subscription.set_plan', 'subscription_plans', p_code,
    jsonb_strip_nulls(jsonb_build_object(
      'price_uzs', p_price_uzs, 'is_active', p_is_active,
      'entitlements', p_entitlements, 'duration_days', p_duration_days,
      'trial_days', p_trial_days)));
end;
$$;

revoke all on function public.admin_set_plan(text, numeric, boolean, jsonb, int, int) from public, anon;
grant execute on function public.admin_set_plan(text, numeric, boolean, jsonb, int, int) to authenticated;

-- Create a code, or change one that exists (same code). Every field is
-- written as given, so the panel sends the whole row.
create or replace function public.admin_upsert_promo_code(
  p_code            text,
  p_percent_off     int,
  p_audience        text        default null,
  p_plan_code       text        default null,
  p_max_redemptions int         default null,
  p_valid_until     timestamptz default null,
  p_note            text        default null
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
begin
  if not public.is_admin() then raise exception 'admin only'; end if;

  insert into public.promo_codes
    (code, percent_off, audience, plan_code, max_redemptions, valid_until, note, created_by)
  values
    (v_code, p_percent_off, nullif(p_audience, ''), nullif(p_plan_code, ''),
     p_max_redemptions, p_valid_until, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  on conflict (code) do update
     set percent_off     = excluded.percent_off,
         audience        = excluded.audience,
         plan_code       = excluded.plan_code,
         max_redemptions = excluded.max_redemptions,
         valid_until     = excluded.valid_until,
         note            = excluded.note,
         updated_at      = now();

  perform public.admin_audit(
    'subscription.promo_upsert', 'promo_codes', v_code,
    jsonb_strip_nulls(jsonb_build_object(
      'percent_off', p_percent_off, 'audience', nullif(p_audience, ''),
      'plan_code', nullif(p_plan_code, ''), 'max_redemptions', p_max_redemptions,
      'valid_until', p_valid_until)));
  return v_code;
end;
$$;

revoke all on function public.admin_upsert_promo_code(text, int, text, text, int, timestamptz, text) from public, anon;
grant execute on function public.admin_upsert_promo_code(text, int, text, text, int, timestamptz, text) to authenticated;

create or replace function public.admin_set_promo_active(p_code text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  update public.promo_codes
     set is_active = p_active, updated_at = now()
   where code = upper(btrim(p_code));
  if not found then raise exception 'promo not found'; end if;

  perform public.admin_audit(
    'subscription.promo_active', 'promo_codes', upper(btrim(p_code)),
    jsonb_build_object('is_active', p_active));
end;
$$;

revoke all on function public.admin_set_promo_active(text, boolean) from public, anon;
grant execute on function public.admin_set_promo_active(text, boolean) to authenticated;
