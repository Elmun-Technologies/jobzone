-- 0095_wallet_monetization_and_gateway_hardening.sql
-- Hardens the wallet, listing-tier paywall, promotions, admin finance RPCs,
-- and multi-gateway settlement state machine against money/concurrency bugs:
--
--   1. Free-first-vacancy parallel race (`public.guard_job_publish`, 0066) &
--      cron safety (`public.publish_due_jobs`, 0066):
--      - Lock the owning `public.companies` row (`FOR UPDATE`) inside
--        `guard_job_publish()` before checking whether the company already has
--        a `first_published_at IS NOT NULL` listing, preventing concurrent
--        `INSERT`/`UPDATE` calls from publishing multiple paid listings for free.
--      - Reject publishing under a moderated (`blocked_at IS NOT NULL`) company.
--      - Harden `publish_due_jobs()` against `posted_by IS NULL` (`23502` crash
--        that aborted the entire cron batch), skip blocked companies, and
--        restrict `EXECUTE` to `service_role`.
--
--   2. Monotonic tier preservation (`public.apply_promotion`, 0063 / 0076):
--      - Never downgrade an existing higher `jobs.boost_kind` (`premium` >
--        `brand` > `null`) if an older lower-tier order settles out of order.
--      - Stamp `first_published_at` explicitly when transitioning a draft to open.
--
--   3. Wallet-funded tier purchases & upgrades (`public.buy_promotion`, 0043):
--      - 0063 deactivated `top`/`featured` products in favor of `tier_*`
--        (`kind = 'tier'`), and 0085 wired real-money wallet top-ups specifically
--        so employers could spend Hamyon balance via `buy_promotion()`, yet
--        `buy_promotion()` still rejected `kind = 'tier'` with `not_purchasable`.
--      - Teach `buy_promotion()` to purchase `kind = 'tier'` for both drafts
--        (publishing unscheduled drafts or preserving future `publish_at`
--        schedules, matching 0076) and live `open` listings (strict tier
--        upgrades only, matching 0075), while retaining legacy `top`/`featured`
--        support and serializing under both row lock and company advisory lock.
--
--   4. Anti-bait-and-switch order creation (`public.create_listing_order`, 0075)
--      & concurrent top-up deduplication (`public.create_topup_order`, 0085):
--      - Never mutate an existing `pending` `promotion_orders` row in place once
--        any active `payment_transactions` row (`state IN (1, 2)`) references it;
--        if the employer switches from `tier_standard` (39 900) to `tier_premium`
--        (99 900) mid-checkout, mint a fresh `order_id` so completing the
--        earlier 39 900 gateway session cannot unlock `tier_premium`.
--      - Serialize `create_topup_order` per company with `pg_advisory_xact_lock`
--        so simultaneous taps reuse one pending top-up row.
--
--   5. Payme active-order concurrency index & cross-provider settlement safety
--      (`public.gateway_order`, `public.gateway_settle_order`, 0085):
--      - Partial unique index `payment_transactions_payme_active_order_idx`
--        prevents two concurrent Payme `CreateTransaction` requests with distinct
--        Payme IDs from both entering `state IN (1, 2)` for the same order.
--      - Fix critical `gateway_settle_order` bug where `p_status = 'cancelled'`
--        (e.g. an expired Rahmat/Click attempt) overwrote an already `'paid'`
--        `promotion_orders` row or reversed an already `'completed'`
--        `wallet_transactions` top-up paid via another gateway! `'cancelled'`
--        now affects ONLY `'pending'` orders with no performed (`state = 2`)
--        gateway transaction; only `'refunded'` may reverse a settled order, and
--        `'paid'` verifies the recorded `payment_transactions.amount_uzs` covers
--        the expected catalog/top-up price.
--
--   6. Direct PostgREST RLS & admin finance RPC hardening (0011/0033/0055/0069):
--      - Enforce catalog-authentic `amount_uzs` on client `promotion_orders`
--        inserts and integer `5 000 .. 50 000 000` bounds on client
--        `wallet_transactions` top-up inserts.
--      - Row-lock `admin_set_topup_status`, stamp `completed_at = now()` in
--        `admin_set_order_status` / `admin_credit_wallet`, guard against
--        negative balances on admin debits, and revoke `PUBLIC`/`anon` execute.

-- ===========================================================================
-- 1. Free-first-vacancy row-lock guard & crash-safe publish_due_jobs()
-- ===========================================================================
create or replace function public.guard_job_publish()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_blocked boolean := false;
begin
  if new.status <> 'open' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'open' then
    return new;
  end if;

  -- Serialize concurrent publishes for the same company so two simultaneous
  -- requests cannot both pass the "first vacancy is free" check.
  if new.company_id is not null then
    select (c.blocked_at is not null)
      into v_company_blocked
      from public.companies c
     where c.id = new.company_id
       for update;
  end if;

  if tg_op = 'UPDATE' then
    new.first_published_at := coalesce(old.first_published_at, now());
    if old.first_published_at is not null then
      if coalesce(v_company_blocked, false)
         and auth.uid() is not null
         and not public.is_admin() then
        raise exception 'company_blocked';
      end if;
      return new;
    end if;
  else
    new.first_published_at := coalesce(new.first_published_at, now());
  end if;

  if auth.uid() is null then
    return new;
  end if;
  if coalesce(current_setting('app.applying_promotion', true), '0') = '1' then
    return new;
  end if;
  if public.is_admin() then
    return new;
  end if;

  if coalesce(v_company_blocked, false) then
    raise exception 'company_blocked';
  end if;

  if not exists (
    select 1
      from public.jobs j
     where j.company_id = new.company_id
       and j.id <> new.id
       and j.first_published_at is not null
  ) then
    return new;
  end if;

  if exists (
    select 1
      from public.promotion_orders o
      join public.promotion_products p on p.code = o.product_code
     where o.job_id = new.id
       and o.status = 'paid'
       and p.kind = 'tier'
  ) then
    return new;
  end if;

  raise exception 'payment_required';
end;
$$;

revoke all on function public.guard_job_publish() from public, anon, authenticated;

create or replace function public.publish_due_jobs()
  returns integer
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_count     integer := 0;
  v_recipient uuid;
  r           record;
begin
  for r in
    select j.id, j.company_id, j.posted_by, j.title, c.owner_id, c.blocked_at
      from public.jobs j
      join public.companies c on c.id = j.company_id
     where j.status = 'draft'
       and j.publish_at is not null
       and j.publish_at <= now()
       for update of j skip locked
  loop
    perform 1 from public.companies where id = r.company_id for update;

    if r.blocked_at is not null then
      update public.jobs set publish_at = null where id = r.id;
      continue;
    end if;

    if not exists (
         select 1 from public.jobs x
          where x.company_id = r.company_id
            and x.id <> r.id
            and x.first_published_at is not null)
       or exists (
         select 1
           from public.promotion_orders o
           join public.promotion_products p on p.code = o.product_code
          where o.job_id = r.id
            and o.status = 'paid'
            and p.kind = 'tier')
    then
      update public.jobs
         set status = 'open',
             publish_at = null,
             posted_at = now(),
             first_published_at = coalesce(first_published_at, now())
       where id = r.id;
      v_count := v_count + 1;
    else
      update public.jobs
         set publish_at = null
       where id = r.id;
      v_recipient := coalesce(r.posted_by, r.owner_id);
      if v_recipient is not null then
        insert into public.notifications (recipient_id, type, title, body, data)
        values (
          v_recipient,
          'system',
          r.title,
          'Rejalashtirilgan eʼlonni chiqarish uchun toʻlov kerak — «Mening vakansiyalarim»dan tarif tanlab toʻlang.',
          jsonb_build_object('job_id', r.id, 'reason', 'payment_required')
        );
      end if;
    end if;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.publish_due_jobs() from public, anon, authenticated;
grant execute on function public.publish_due_jobs() to service_role;

-- ===========================================================================
-- 2. Monotonic tier preservation in apply_promotion()
-- ===========================================================================
create or replace function public.apply_promotion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_days      int;
  v_kind      text;
  v_tier      text;
  v_scheduled boolean;
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    new.paid_at := coalesce(new.paid_at, now());
    if new.job_id is not null then
      select duration_days, kind into v_days, v_kind
        from public.promotion_products
       where code = new.product_code;

      if v_kind = 'tier' then
        v_tier := case new.product_code
          when 'tier_brand'   then 'brand'
          when 'tier_premium' then 'premium'
          else null
        end;

        select j.status = 'draft'
               and j.publish_at is not null
               and j.publish_at > now()
          into v_scheduled
          from public.jobs j
         where j.id = new.job_id
           for update;

        perform set_config('app.applying_promotion', '1', true);
        update public.jobs
           set status = case
                 when coalesce(v_scheduled, false) then status
                 when status = 'draft' then 'open'
                 else status
               end,
               posted_at = case
                 when coalesce(v_scheduled, false) then posted_at
                 else coalesce(posted_at, now())
               end,
               first_published_at = case
                 when coalesce(v_scheduled, false) then first_published_at
                 else coalesce(first_published_at, now())
               end,
               -- Monotonic tier rank: never downgrade premium -> brand/null.
               boost_kind = case
                 when boost_kind = 'premium' or v_tier = 'premium' then 'premium'
                 when boost_kind = 'brand'   or v_tier = 'brand'   then 'brand'
                 else boost_kind
               end,
               boosted_until = case
                 when v_tier is null and boost_kind is null then boosted_until
                 else greatest(
                   coalesce(boosted_until, now()),
                   coalesce(expires_at, now() + interval '365 days')
                 )
               end
         where id = new.job_id;
        perform set_config('app.applying_promotion', '0', true);

      elsif v_days is not null then
        perform set_config('app.applying_promotion', '1', true);
        update public.jobs
           set boosted_until =
                 greatest(coalesce(boosted_until, now()), now())
                 + make_interval(days => v_days),
               boost_kind = case
                 when boost_kind in ('premium', 'brand') then boost_kind
                 else v_kind
               end
         where id = new.job_id;
        perform set_config('app.applying_promotion', '0', true);
      end if;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.apply_promotion() from public, anon, authenticated;

-- ===========================================================================
-- 3. Wallet-funded tier + legacy boost purchases via buy_promotion()
-- ===========================================================================
create or replace function public.buy_promotion(
  p_job_id uuid,
  p_product_code text
) returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id  uuid;
  v_blocked_at  timestamptz;
  v_status      text;
  v_boost_kind  text;
  v_publish_at  timestamptz;
  v_price       numeric;
  v_days        int;
  v_kind        text;
  v_tier        text;
  v_have        int;
  v_want        int;
  v_scheduled   boolean;
  v_balance     numeric;
  v_new_until   timestamptz;
begin
  select j.company_id, c.blocked_at, j.status, j.boost_kind, j.publish_at
    into v_company_id, v_blocked_at, v_status, v_boost_kind, v_publish_at
    from public.jobs j
    join public.companies c on c.id = j.company_id
   where j.id = p_job_id
     and c.owner_id = auth.uid()
     for update of j;

  if v_company_id is null then
    raise exception 'not_owner';
  end if;
  if v_blocked_at is not null then
    raise exception 'company_blocked';
  end if;

  select price_uzs, duration_days, kind
    into v_price, v_days, v_kind
    from public.promotion_products
   where code = p_product_code
     and is_active = true;

  if v_price is null then
    raise exception 'unknown_product';
  end if;
  if v_price <= 0 then
    raise exception 'not_purchasable';
  end if;

  if v_kind = 'tier' then
    if v_status not in ('draft', 'open') then
      raise exception 'not_open';
    end if;
    if v_status = 'open' then
      v_have := case v_boost_kind
        when 'premium' then 2
        when 'brand'   then 1
        else 0
      end;
      v_want := case p_product_code
        when 'tier_premium' then 2
        when 'tier_brand'   then 1
        else 0
      end;
      if v_want <= v_have then
        raise exception 'not_an_upgrade';
      end if;
    end if;
  elsif v_kind in ('top', 'featured') and v_days is not null then
    if v_status <> 'open' then
      raise exception 'not_open';
    end if;
  else
    raise exception 'not_purchasable';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_company_id::text));

  select coalesce(sum(amount_uzs), 0)
    into v_balance
    from public.wallet_transactions
   where company_id = v_company_id
     and status = 'completed';

  if v_balance - v_price < 0 then
    raise exception 'insufficient_funds';
  end if;

  insert into public.wallet_transactions
    (company_id, kind, amount_uzs, status, description, created_by, completed_at)
  values
    (v_company_id, 'spend', -v_price, 'completed',
     'Reklama: ' || p_product_code, auth.uid(), now());

  perform set_config('app.applying_promotion', '1', true);

  insert into public.promotion_orders
    (company_id, job_id, product_code, amount_uzs, status, created_by, paid_at)
  values
    (v_company_id, p_job_id, p_product_code, v_price, 'paid', auth.uid(), now());

  if v_kind = 'tier' then
    v_tier := case p_product_code
      when 'tier_brand'   then 'brand'
      when 'tier_premium' then 'premium'
      else null
    end;
    v_scheduled := (
      v_status = 'draft'
      and v_publish_at is not null
      and v_publish_at > now()
    );

    update public.jobs
       set status = case
             when v_scheduled then status
             when status = 'draft' then 'open'
             else status
           end,
           posted_at = case
             when v_scheduled then posted_at
             else coalesce(posted_at, now())
           end,
           first_published_at = case
             when v_scheduled then first_published_at
             else coalesce(first_published_at, now())
           end,
           boost_kind = case
             when boost_kind = 'premium' or v_tier = 'premium' then 'premium'
             when boost_kind = 'brand'   or v_tier = 'brand'   then 'brand'
             else boost_kind
           end,
           boosted_until = case
             when v_tier is null and boost_kind is null then boosted_until
             else greatest(
               coalesce(boosted_until, now()),
               coalesce(expires_at, now() + interval '365 days')
             )
           end
     where id = p_job_id
     returning coalesce(boosted_until, now()) into v_new_until;
    perform set_config('app.applying_promotion', '0', true);
  else
    update public.jobs
       set boosted_until =
             greatest(coalesce(boosted_until, now()), now())
             + make_interval(days => v_days),
           boost_kind = case
             when boost_kind in ('premium', 'brand') then boost_kind
             else v_kind
           end
     where id = p_job_id
     returning boosted_until into v_new_until;
    perform set_config('app.applying_promotion', '0', true);
  end if;

  return coalesce(v_new_until, now());
end;
$$;

revoke all on function public.buy_promotion(uuid, text) from public, anon;
grant execute on function public.buy_promotion(uuid, text) to authenticated;

-- ===========================================================================
-- 4. Anti-bait-and-switch create_listing_order & locked create_topup_order
-- ===========================================================================
create or replace function public.create_listing_order(
  p_job_id uuid,
  p_tier_code text
) returns table (order_id uuid, amount_uzs numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id   uuid;
  v_blocked_at   timestamptz;
  v_status       text;
  v_boost_kind   text;
  v_price        numeric;
  v_kind         text;
  v_order_id     uuid;
  v_order_code   text;
  v_order_amount numeric;
  v_has_active   boolean := false;
  v_have         int;
  v_want         int;
begin
  select j.company_id, c.blocked_at, j.status, j.boost_kind
    into v_company_id, v_blocked_at, v_status, v_boost_kind
    from public.jobs j
    join public.companies c on c.id = j.company_id
   where j.id = p_job_id
     and c.owner_id = auth.uid()
     for update of j;

  if v_company_id is null then
    raise exception 'not_owner';
  end if;
  if v_blocked_at is not null then
    raise exception 'company_blocked';
  end if;
  if v_status not in ('draft', 'open') then
    raise exception 'not_draft';
  end if;

  select price_uzs, kind
    into v_price, v_kind
    from public.promotion_products
   where code = p_tier_code
     and is_active = true;
  if v_price is null then
    raise exception 'unknown_product';
  end if;
  if v_kind <> 'tier' or v_price <= 0 then
    raise exception 'not_a_tier';
  end if;

  if v_status = 'open' then
    v_have := case v_boost_kind
      when 'premium' then 2
      when 'brand'   then 1
      else 0
    end;
    v_want := case p_tier_code
      when 'tier_premium' then 2
      when 'tier_brand'   then 1
      else 0
    end;
    if v_want <= v_have then
      raise exception 'not_an_upgrade';
    end if;
  end if;

  select o.id, o.product_code, o.amount_uzs
    into v_order_id, v_order_code, v_order_amount
    from public.promotion_orders o
   where o.job_id = p_job_id
     and o.status = 'pending'
   order by o.created_at desc
   limit 1
     for update;

  if v_order_id is not null then
    select exists (
      select 1
        from public.payment_transactions pt
       where pt.order_id = v_order_id
         and pt.state in (1, 2)
    ) into v_has_active;
  end if;

  if v_order_id is null then
    insert into public.promotion_orders
      (company_id, job_id, product_code, amount_uzs, status, created_by)
    values
      (v_company_id, p_job_id, p_tier_code, v_price, 'pending', auth.uid())
    returning id into v_order_id;
  elsif v_has_active then
    -- An active gateway session has already locked an amount on v_order_id.
    -- Reuse ONLY if tier + price match; never retarget an in-flight order!
    if v_order_code is distinct from p_tier_code
       or v_order_amount is distinct from v_price then
      insert into public.promotion_orders
        (company_id, job_id, product_code, amount_uzs, status, created_by)
      values
        (v_company_id, p_job_id, p_tier_code, v_price, 'pending', auth.uid())
      returning id into v_order_id;
    end if;
  else
    update public.promotion_orders
       set product_code = p_tier_code,
           amount_uzs   = v_price
     where id = v_order_id;
  end if;

  order_id := v_order_id;
  amount_uzs := v_price;
  return next;
end;
$$;

revoke all on function public.create_listing_order(uuid, text) from public, anon;
grant execute on function public.create_listing_order(uuid, text) to authenticated;

create or replace function public.create_topup_order(
  p_amount_uzs numeric,
  p_company_id uuid default null
) returns table (order_id uuid, amount_uzs numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_min        numeric := 5000;
  v_max        numeric := 50000000;
  v_amount     numeric;
  v_company    uuid;
  v_blocked_at timestamptz;
  v_order      uuid;
begin
  if auth.uid() is null then
    raise exception 'not_owner';
  end if;
  if p_amount_uzs is null or p_amount_uzs::text = 'NaN' then
    raise exception 'amount_out_of_range';
  end if;
  v_amount := round(p_amount_uzs);

  if p_company_id is not null then
    select c.id, c.blocked_at
      into v_company, v_blocked_at
      from public.companies c
     where c.id = p_company_id
       and c.owner_id = auth.uid();
  else
    select c.id, c.blocked_at
      into v_company, v_blocked_at
      from public.companies c
     where c.owner_id = auth.uid()
     order by c.created_at
     limit 1;
  end if;
  if v_company is null then
    raise exception 'not_owner';
  end if;
  if v_blocked_at is not null then
    raise exception 'company_blocked';
  end if;

  if v_amount < v_min or v_amount > v_max then
    raise exception 'amount_out_of_range';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_company::text));

  select t.id into v_order
    from public.wallet_transactions t
   where t.company_id = v_company
     and t.kind = 'topup'
     and t.status = 'pending'
     and t.amount_uzs = v_amount
     and not exists (
       select 1
         from public.payment_transactions pt
        where pt.order_id = t.id
          and pt.state = 2
     )
   order by t.created_at desc
   limit 1;

  if v_order is null then
    insert into public.wallet_transactions
      (company_id, kind, amount_uzs, status, description, created_by)
    values
      (v_company, 'topup', v_amount, 'pending', 'Hamyonni to''ldirish', auth.uid())
    returning id into v_order;
  end if;

  order_id := v_order;
  amount_uzs := v_amount;
  return next;
end;
$$;

revoke all on function public.create_topup_order(numeric, uuid) from public, anon;
grant execute on function public.create_topup_order(numeric, uuid) to authenticated;

-- ===========================================================================
-- 5. Payme concurrency index & hardened gateway_order / gateway_settle_order
-- ===========================================================================
-- Cancel any duplicate Payme state IN (1, 2) rows on the same order before
-- creating the partial unique index, keeping the performed (state=2) or newest.
update public.payment_transactions pt
   set state = -1,
       cancel_time = coalesce(pt.cancel_time, (extract(epoch from now()) * 1000)::bigint)
  from (
    select id
      from (
        select id,
               row_number() over (
                 partition by order_id
                 order by (case when state = 2 then 0 else 1 end), created_at desc, id desc
               ) as rn
          from public.payment_transactions
         where provider = 'payme'
           and state in (1, 2)
      ) ranked
     where ranked.rn > 1
  ) dup
 where pt.id = dup.id
   and pt.state = 1;

create unique index if not exists payment_transactions_payme_active_order_idx
  on public.payment_transactions (order_id)
  where provider = 'payme' and state in (1, 2);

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

  -- ── B) wallet_transactions (kind = 'topup') ──────────────────────────────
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

-- ===========================================================================
-- 6. Direct PostgREST RLS & admin finance RPC hardening
-- ===========================================================================
drop policy if exists "wallet insert pending topup by owner" on public.wallet_transactions;
create policy "wallet insert pending topup by owner"
  on public.wallet_transactions for insert to authenticated
  with check (
    kind = 'topup'
    and status = 'pending'
    and amount_uzs >= 5000
    and amount_uzs <= 50000000
    and amount_uzs = trunc(amount_uzs)
    and completed_at is null
    and external_ref is null
    and created_by = auth.uid()
    and exists (
      select 1
        from public.companies c
       where c.id = wallet_transactions.company_id
         and c.owner_id = auth.uid()
         and c.blocked_at is null
    )
  );

create or replace function public.guard_promotion_order_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_price numeric;
begin
  -- Privileged internal inserts (buy_promotion / service_role / postgres)
  -- pass through untouched; direct authenticated PostgREST inserts are stamped
  -- to the active catalog price and stripped of paid_at / external_ref.
  if coalesce(current_setting('app.applying_promotion', true), '0') = '1'
     or coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role'
     or auth.uid() is null then
    return new;
  end if;
  if new.status = 'paid' then
    -- Client RLS already blocks status <> 'pending'; belt-and-braces.
    raise exception 'client cannot insert paid order' using errcode = '42501';
  end if;

  select price_uzs
    into v_price
    from public.promotion_products
   where code = new.product_code
     and is_active = true;

  if v_price is null or v_price <= 0 then
    raise exception 'unknown_or_free_product' using errcode = '23514';
  end if;

  new.amount_uzs := v_price;
  new.paid_at := null;
  new.external_ref := null;
  return new;
end;
$$;

revoke all on function public.guard_promotion_order_insert() from public, anon, authenticated;

drop trigger if exists trg_guard_promotion_order_insert on public.promotion_orders;
create trigger trg_guard_promotion_order_insert
  before insert on public.promotion_orders
  for each row execute function public.guard_promotion_order_insert();

drop policy if exists "orders insert pending by company owner" on public.promotion_orders;
create policy "orders insert pending by company owner"
  on public.promotion_orders for insert to authenticated
  with check (
    status = 'pending'
    and paid_at is null
    and external_ref is null
    and created_by = auth.uid()
    and exists (
      select 1
        from public.companies c
       where c.id = promotion_orders.company_id
         and c.owner_id = auth.uid()
         and c.blocked_at is null
    )
  );

create or replace function public.admin_set_topup_status(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_from text;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_status not in ('completed', 'cancelled') then
    raise exception 'invalid status';
  end if;

  select kind, status
    into v_kind, v_from
    from public.wallet_transactions
   where id = p_id
     for update;

  if v_kind is null then raise exception 'transaction not found'; end if;
  if v_kind <> 'topup' then
    raise exception 'only a pending topup can be settled';
  end if;
  if v_from = p_status then
    return;
  end if;
  if v_from <> 'pending' then
    raise exception 'only a pending topup can be settled';
  end if;

  update public.wallet_transactions
     set status       = p_status,
         completed_at = case when p_status = 'completed' then now() else completed_at end
   where id = p_id;

  perform public.admin_audit(
    'wallet.set_topup_status', 'wallet_transactions', p_id::text,
    jsonb_build_object('status', p_status)
  );
end;
$$;

revoke all on function public.admin_set_topup_status(uuid, text) from public, anon;
grant execute on function public.admin_set_topup_status(uuid, text) to authenticated;

create or replace function public.admin_set_order_status(
  p_id uuid,
  p_status text,
  p_reason text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from    text;
  v_company uuid;
  v_job     uuid;
  v_amount  numeric;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_status not in ('paid', 'cancelled', 'refunded') then
    raise exception 'invalid status';
  end if;

  select status, company_id, job_id, amount_uzs
    into v_from, v_company, v_job, v_amount
    from public.promotion_orders
   where id = p_id
     for update;
  if v_from is null then raise exception 'order not found'; end if;
  if v_from = p_status then
    return;
  end if;

  update public.promotion_orders
     set status = p_status
   where id = p_id;

  if v_from = 'paid' and p_status in ('refunded', 'cancelled') then
    if v_amount is not null and v_amount > 0 then
      perform pg_advisory_xact_lock(hashtext(v_company::text));
      if not exists (
        select 1
          from public.wallet_transactions wt
         where wt.company_id = v_company
           and wt.kind = 'refund'
           and wt.external_ref = p_id::text
      ) then
        insert into public.wallet_transactions
          (company_id, kind, amount_uzs, status, description, external_ref, created_by, completed_at)
        values (
          v_company,
          'refund',
          v_amount,
          'completed',
          coalesce(nullif(btrim(p_reason), ''), 'Order ' || p_id::text || ' ' || p_status),
          p_id::text,
          auth.uid(),
          now()
        );
      end if;
    end if;
    if v_job is not null then
      perform set_config('app.applying_promotion', '1', true);
      update public.jobs
         set boosted_until = null,
             boost_kind    = null
       where id = v_job;
      perform set_config('app.applying_promotion', '0', true);
    end if;
  end if;

  perform public.admin_audit(
    'order.set_status', 'promotion_orders', p_id::text,
    jsonb_build_object(
      'status', p_status,
      'from', v_from,
      'reason', nullif(btrim(p_reason), ''),
      'reversed_amount_uzs', case
        when v_from = 'paid' and p_status in ('refunded', 'cancelled') then v_amount
        else null
      end
    )
  );
end;
$$;

revoke all on function public.admin_set_order_status(uuid, text, text) from public, anon;
grant execute on function public.admin_set_order_status(uuid, text, text) to authenticated;

revoke all on function public.admin_set_order_status(uuid, text) from public, anon;
grant execute on function public.admin_set_order_status(uuid, text) to authenticated;

create or replace function public.admin_credit_wallet(
  p_company uuid,
  p_amount_uzs numeric,
  p_kind text,
  p_reason text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id      uuid;
  v_balance numeric;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_kind not in ('bonus', 'refund', 'spend', 'topup') then
    raise exception 'invalid kind';
  end if;
  if p_amount_uzs is null or p_amount_uzs = 0 then
    raise exception 'amount must be non-zero';
  end if;
  if p_amount_uzs <> trunc(p_amount_uzs) then
    raise exception 'amount must be a whole number of som';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'reason is required';
  end if;
  if not exists (select 1 from public.companies where id = p_company) then
    raise exception 'company not found';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_company::text));

  if p_amount_uzs < 0 then
    select coalesce(sum(amount_uzs), 0)
      into v_balance
      from public.wallet_transactions
     where company_id = p_company
       and status = 'completed';
    if v_balance + p_amount_uzs < 0 then
      raise exception 'insufficient_funds';
    end if;
  end if;

  insert into public.wallet_transactions
    (company_id, kind, amount_uzs, status, description, created_by, completed_at)
  values (
    p_company, p_kind, p_amount_uzs, 'completed', btrim(p_reason), auth.uid(), now()
  )
  returning id into v_id;

  perform public.admin_audit(
    'wallet.credit', 'wallet_transactions', v_id::text,
    jsonb_build_object(
      'company_id', p_company,
      'amount_uzs', p_amount_uzs,
      'kind', p_kind,
      'reason', btrim(p_reason)
    )
  );
  return v_id;
end;
$$;

revoke all on function public.admin_credit_wallet(uuid, numeric, text, text) from public, anon;
grant execute on function public.admin_credit_wallet(uuid, numeric, text, text) to authenticated;

revoke all on function public.admin_set_product_price(text, numeric, boolean) from public, anon;
grant execute on function public.admin_set_product_price(text, numeric, boolean) to authenticated;
