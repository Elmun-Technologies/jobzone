-- 0120: no plan lists team_seats any more; the rest of the plan is intact.
do $$
begin
  if exists (select 1 from public.subscription_plans
              where entitlements ? 'team_seats') then
    raise exception 'a plan still lists team_seats';
  end if;
  if not exists (select 1 from public.subscription_plans
                  where code = 'employer_business'
                    and (entitlements ->> 'analytics')::boolean
                    and (entitlements ->> 'brand_listings')::int = 3) then
    raise exception 'employer_business lost other features';
  end if;
  if not exists (select 1 from public.subscription_plans
                  where code = 'employer_pro'
                    and (entitlements ->> 'premium_employer')::boolean) then
    raise exception 'employer_pro lost other features';
  end if;
end $$;
