-- A promo code remains private until an administrator explicitly publishes it.
-- No grants change on promo_codes. Only the best eligible offer per active
-- paid plan can be advertised, and checkout still validates the price (0114).
alter table public.promo_codes
  add column is_public boolean not null default false;

-- admin_upsert_promo_code and admin_set_promo_active both update this table.
-- Republishing requires a new decision if terms changed or a code was paused.
-- Editing only the internal note must not affect a campaign.
create function public.reset_promo_publication()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if not new.is_active or
     (new.code, new.percent_off, new.audience, new.plan_code, new.max_redemptions, new.valid_until)
       is distinct from
     (old.code, old.percent_off, old.audience, old.plan_code, old.max_redemptions, old.valid_until) then
    new.is_public := false;
  end if;
  return new;
end;
$$;
revoke all on function public.reset_promo_publication() from public, anon, authenticated;

create trigger trg_reset_promo_publication
before update on public.promo_codes
for each row when (old.is_public)
execute function public.reset_promo_publication();

create function public.admin_set_promo_public(p_code text, p_public boolean)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  promo public.promo_codes%rowtype;
begin
  if not public.is_admin() or not exists (
    select 1 from public.profiles p
     where p.id = auth.uid() and p.suspended_at is null
  ) then raise exception 'admin only'; end if;
  if p_public is null then raise exception 'invalid_visibility'; end if;

  select * into promo from public.promo_codes
   where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'promo not found'; end if;
  if p_public then
    if not promo.is_active then raise exception 'promo_inactive'; end if;
    if promo.valid_until is null or not isfinite(promo.valid_until) or promo.valid_until <= now() then
      raise exception 'promo_expiry_required';
    end if;
  end if;
  if promo.is_public = p_public then return; end if;

  update public.promo_codes set is_public = p_public, updated_at = now()
   where code = promo.code;

  -- As in 0114 the code identifies the audited row. Never copy private notes.
  perform public.admin_audit(
    'subscription.promo_public', 'promo_codes', promo.code,
    jsonb_build_object('is_public', p_public));
end;
$$;
revoke all on function public.admin_set_promo_public(text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_promo_public(text, boolean) to authenticated;

-- Signed-in visitors must see their own result. A used code drops out across
-- all plans, leaving the next-best eligible code. An anonymous visitor gets
-- the general offer, whose eligibility is checked again after sign-in.
create function public.public_plan_offers()
returns table (
  plan_code text, code text, percent_off int,
  list_price numeric, amount numeric, valid_until timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with eligible as materialized (
    select c.code, c.percent_off, c.audience, c.plan_code, c.valid_until
      from public.promo_codes c
     where public.subscriptions_enabled()
       and c.is_public and c.is_active
       and c.valid_until > now() and isfinite(c.valid_until)
       and not exists (
         select 1 from public.subscription_orders o
          where o.promo_code = c.code and o.status = 'paid' and o.user_id = auth.uid())
       and (c.max_redemptions is null or c.max_redemptions > (
         select count(*) from public.subscription_orders o
          where o.promo_code = c.code and o.status = 'paid'))
  ), best as materialized (
    select distinct on (p.code) p.code as plan_code, c.code, c.valid_until
      from public.subscription_plans p
      join eligible c on (c.audience is null or c.audience = p.audience)
                     and (c.plan_code is null or c.plan_code = p.code)
     where p.rank > 0 and p.is_active
     order by p.code, c.percent_off desc, c.valid_until, c.code
  )
  select b.plan_code, price.code, price.percent_off, price.list_price,
         price.amount, b.valid_until
    from best b
    cross join lateral public._promo_price(auth.uid(), b.plan_code, b.code) price
   order by b.plan_code;
$$;
revoke all on function public.public_plan_offers() from public;
grant execute on function public.public_plan_offers() to anon, authenticated;
