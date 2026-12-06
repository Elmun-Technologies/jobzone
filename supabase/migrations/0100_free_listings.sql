-- 0100_free_listings.sql
-- Posting a vacancy is free.
--
-- Product decision: an employer posts as many vacancies as they need at no
-- charge, and every vacancy is reposted to the Yolla Telegram channels
-- (0058). Revenue is planned later from advertising in those channels, not
-- from listings.
--
-- 0066/0095 enforce "first vacancy free, then pay per listing" in the
-- database: guard_job_publish() raises `payment_required` on a 2nd+ market
-- entry with no paid tier order, and publish_due_jobs() parks such a
-- scheduled draft. This migration puts that rule behind one platform setting
-- instead of deleting it, so the paid path (tiers, gateway callbacks,
-- apply_promotion) stays intact and can be switched back on from the admin
-- panel without a migration:
--
--   platform_settings['listing_payment'] = {"required": false}   -- default
--
-- With required = false:
--   * guard_job_publish() lets every market entry through (the blocked-company
--     check and the first_published_at stamp still apply);
--   * publish_due_jobs() publishes every due draft of an unblocked company.
-- Paid tiers can still be bought (they set boost/visual tier through
-- apply_promotion); they just stop being a condition for going live.
--
-- Both clients read the same setting (web `isListingPaymentRequired`, mobile
-- `EmployerJobsRepository.listingPaymentDue`) so they never send an employer
-- to a checkout the database no longer requires.

-- ---------------------------------------------------------------------------
-- 1. The setting + a reader both triggers share.
-- ---------------------------------------------------------------------------
insert into public.platform_settings (key, value)
values ('listing_payment', jsonb_build_object('required', false))
on conflict (key) do nothing;

create or replace function public.listing_payment_required()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select (s.value ->> 'required')::boolean
       from public.platform_settings s
      where s.key = 'listing_payment'),
    false
  );
$$;

revoke all on function public.listing_payment_required() from public;
grant execute on function public.listing_payment_required()
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. guard_job_publish(): 0095 body, with the payment rule behind the setting.
-- ---------------------------------------------------------------------------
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

  -- Free listings: nothing more to check.
  if not public.listing_payment_required() then
    return new;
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

-- ---------------------------------------------------------------------------
-- 3. publish_due_jobs(): 0095 body; free listings publish every due draft.
-- ---------------------------------------------------------------------------
create or replace function public.publish_due_jobs()
  returns integer
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_count     integer := 0;
  v_recipient uuid;
  v_paid_only boolean := public.listing_payment_required();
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

    if not v_paid_only
       or not exists (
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
