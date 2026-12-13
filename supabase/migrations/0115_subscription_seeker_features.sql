-- 0115_subscription_seeker_features.sql
-- Three seeker plan features go live (0109 only listed them in the catalog):
--
--   saved_searches        a total count of saved searches (-1 = no limit).
--                         The free plan keeps 2; new ones past it are refused
--                         with `saved_search_limit`. Searches saved before the
--                         switch was turned on stay.
--   application_priority  an application of an entitled seeker is stamped
--                         `priority = true` at insert; both employer lists
--                         sort it first. Only the database sets it.
--   resume_views          an employer opening a seeker's résumé is logged
--                         (one row per company, seeker and day). Everyone sees
--                         how many companies looked this month; the list of
--                         who looked is for entitled seekers.
--
-- Like everything in 0109, nothing changes while
-- platform_settings['subscriptions'].enabled is false: no limit applies and no
-- application is marked priority. Views are logged either way (so the count
-- is real on the day the switch is turned on), but only an entitled seeker
-- reads the list.

-- ---------------------------------------------------------------------------
-- 1. A limit of any user (server side; entitlement_limit() is the caller's)
-- ---------------------------------------------------------------------------
-- null = no limit (unlimited plan, the key is not part of that side's plans,
-- or subscriptions switched off); a number = the limit (0 = not included).
create or replace function public.user_entitlement_limit(p_user uuid, p_key text)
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
               when not (e.v ? p_key) then null
               when jsonb_typeof(e.v -> p_key) is distinct from 'number' then 0
               when (e.v ->> p_key)::numeric < 0 then null
               else (e.v ->> p_key)::numeric::int
             end
        from (select (public._effective_plan(p_user)).entitlements as v) e
    )
  end;
$$;

revoke all on function public.user_entitlement_limit(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Saved searches: a total limit
-- ---------------------------------------------------------------------------
create or replace function public.guard_saved_search_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit int := public.user_entitlement_limit(new.profile_id, 'saved_searches');
begin
  if v_limit is null then
    return new;
  end if;
  -- One person's inserts are serialised, so two tabs cannot both take the
  -- last free slot.
  perform pg_advisory_xact_lock(hashtextextended('saved_searches:' || new.profile_id::text, 0));
  if (select count(*) from public.saved_searches s where s.profile_id = new.profile_id) >= v_limit then
    raise exception using errcode = 'P0001', message = 'saved_search_limit',
      hint = v_limit::text;
  end if;
  return new;
end;
$$;

revoke all on function public.guard_saved_search_limit() from public, anon, authenticated;

drop trigger if exists trg_saved_search_limit on public.saved_searches;
create trigger trg_saved_search_limit before insert on public.saved_searches
  for each row execute function public.guard_saved_search_limit();

-- The caller's own numbers, for the "2 / 2" line and the upsell.
create or replace function public.my_saved_search_quota()
returns table (used int, quota int)
language sql
stable
security definer
set search_path = public
as $$
  select (select count(*)::int from public.saved_searches s where s.profile_id = auth.uid()),
         public.user_entitlement_limit(auth.uid(), 'saved_searches')
   where auth.uid() is not null;
$$;

revoke all on function public.my_saved_search_quota() from public, anon;
grant execute on function public.my_saved_search_quota() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Application priority
-- ---------------------------------------------------------------------------
alter table public.applications
  add column if not exists priority boolean not null default false;

create index if not exists applications_job_priority_idx
  on public.applications (job_id, priority desc, applied_at desc);

-- Set at insert from the applicant's plan, whatever the client sent; never
-- changed afterwards (a lapsed plan does not demote an application already
-- sent, and a new plan does not promote an old one).
create or replace function public.stamp_application_priority()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.priority := public.subscriptions_enabled()
      and public.user_has_entitlement(new.applicant_id, 'application_priority');
  else
    new.priority := old.priority;
  end if;
  return new;
end;
$$;

revoke all on function public.stamp_application_priority() from public, anon, authenticated;

drop trigger if exists trg_stamp_application_priority on public.applications;
create trigger trg_stamp_application_priority before insert or update on public.applications
  for each row execute function public.stamp_application_priority();

-- ---------------------------------------------------------------------------
-- 4. Who viewed my résumé
-- ---------------------------------------------------------------------------
create table if not exists public.resume_views (
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  company_id  uuid not null references public.companies(id) on delete cascade,
  viewer_id   uuid references public.profiles(id) on delete set null,
  viewed_on   date not null default (now() at time zone 'Asia/Tashkent')::date,
  viewed_at   timestamptz not null default now(),
  primary key (profile_id, company_id, viewed_on)
);
create index if not exists resume_views_profile_idx
  on public.resume_views (profile_id, viewed_at desc);

-- No client reads or writes the table: log_resume_view() writes it,
-- my_resume_view_count() / my_resume_views() read it.
alter table public.resume_views enable row level security;
revoke all on public.resume_views from anon, authenticated;

-- Called by the employer's client when it opens a seeker's résumé. The caller
-- must own a company that is not blocked; the seeker must be a seeker and not
-- the caller. Repeats on the same day only refresh the time.
create or replace function public.log_resume_view(p_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_company uuid;
begin
  if v_uid is null or p_profile_id is null or p_profile_id = v_uid then
    return;
  end if;
  select c.id into v_company
    from public.companies c
   where c.owner_id = v_uid
     and c.blocked_at is null
   order by c.created_at
   limit 1;
  if v_company is null then
    return;
  end if;
  if not exists (select 1 from public.profiles p
                  where p.id = p_profile_id and p.role = 'job_seeker') then
    return;
  end if;
  insert into public.resume_views (profile_id, company_id, viewer_id)
  values (p_profile_id, v_company, v_uid)
  on conflict (profile_id, company_id, viewed_on)
    do update set viewed_at = now(), viewer_id = excluded.viewer_id;
end;
$$;

revoke all on function public.log_resume_view(uuid) from public, anon;
grant execute on function public.log_resume_view(uuid) to authenticated;

-- How many companies looked at the caller's résumé in the last 30 days:
-- shown to everyone (it is the reason to buy the list).
create or replace function public.my_resume_view_count()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(distinct v.company_id)::int
    from public.resume_views v
   where v.profile_id = auth.uid()
     and v.viewed_at > now() - interval '30 days';
$$;

revoke all on function public.my_resume_view_count() from public, anon;
grant execute on function public.my_resume_view_count() to authenticated;

-- The list: last 30 days, newest first, one row per company. Refused without
-- the entitlement (while subscriptions are off everyone has it).
create or replace function public.my_resume_views()
returns table (company_id uuid, company_name text, company_slug text,
               logo_url text, viewed_at timestamptz, views int)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not public.user_has_entitlement(auth.uid(), 'resume_views') then
    raise exception using errcode = 'P0001', message = 'entitlement_required',
      hint = 'resume_views';
  end if;
  return query
    select c.id, c.name, c.slug, c.logo_url, max(v.viewed_at), count(*)::int
      from public.resume_views v
      join public.companies c on c.id = v.company_id
     where v.profile_id = auth.uid()
       and v.viewed_at > now() - interval '30 days'
     group by c.id, c.name, c.slug, c.logo_url
     order by max(v.viewed_at) desc
     limit 100;
end;
$$;

revoke all on function public.my_resume_views() from public, anon;
grant execute on function public.my_resume_views() to authenticated;
