-- Record the most recent visibility switch for each purpose, without
-- interpreting old defaults as consent or keeping a history of locations.
create table private.visibility_choices (
 profile_id uuid references public.profiles(id) on delete cascade,
 purpose text check(purpose in ('offers','area')),
 enabled boolean not null,
 self_changed boolean not null,
 changed_at timestamptz not null default now(),
 primary key(profile_id,purpose)
);
alter table private.visibility_choices enable row level security;
revoke all on private.visibility_choices from public,anon,authenticated;
create function private.record_visibility_choice() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 insert into private.visibility_choices(profile_id,purpose,enabled,self_changed)
 select new.id,k,v,auth.uid() is not distinct from new.id
 from (values ('offers',new.is_open_to_work,old.is_open_to_work),
              ('area',new.share_commute_area,old.share_commute_area)) x(k,v,previous)
 where v is distinct from previous
 on conflict(profile_id,purpose) do update
 set enabled=excluded.enabled,self_changed=excluded.self_changed,changed_at=clock_timestamp();
 return new;
end $$;
revoke all on function private.record_visibility_choice() from public,anon,authenticated;
create trigger visibility_choice after update of is_open_to_work,share_commute_area on public.profiles
 for each row execute function private.record_visibility_choice();

-- Aggregate operational counts only. A profile setting is not proof of a
-- guardian's authorization or a legal basis for international processing.
create function public.discovery_review() returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.is_admin() then raise exception 'admin only'; end if;
 return (
 select jsonb_build_object(
 'offers_unconfirmed',count(*) filter(where p.is_open_to_work and o.profile_id is null),
 'area_unconfirmed',count(*) filter(where p.share_commute_area and a.profile_id is null),
 'under18',count(*) filter(where p.birth_date>(now() at time zone 'Asia/Tashkent')::date-interval '18 years'),
 'no_birth_date',count(*) filter(where p.birth_date is null),
 'missing_map_point',(select count(*) from public.open_discovery_keys where map_lat is null),
 'daily_review',(select count(*) from public.job_feed where status='open' and salary_period='month'
              and currency='UZS' and greatest(salary_min,salary_max) between 1 and 500000)
 )
 from public.profiles p
 left join private.visibility_choices o on o.profile_id=p.id and o.purpose='offers' and o.enabled and o.self_changed
 left join private.visibility_choices a on a.profile_id=p.id and a.purpose='area' and a.enabled and a.self_changed
 where p.role='job_seeker' and p.suspended_at is null);
end $$;
revoke all on function public.discovery_review() from public,anon;
grant execute on function public.discovery_review() to authenticated;
