-- ---------------------------------------------------------------------------
-- 0118_subscription_employer_plus.sql
-- The rest of the employer plan features (0109 catalogue), enforced by the
-- database while `platform_settings['subscriptions'].enabled` is on:
--
--   brand_listings      N vacancies a calendar month (Tashkent) can be lit up
--                       as Brend (boost_kind 'brand') by the owner, free.
--   premium_listings    every open vacancy can be lit up as Premium
--                       (boost_kind 'premium'), no count.
--   vetted_shortlist    the recommended candidates narrowed to people with
--                       work experience and a strong match.
--   verified_shortlist  the same, only workers whose documents were checked.
--   premium_employer    a public badge (`is_premium_employer(company)`); the
--                       early-access rule already reads it (0109).
--   analytics           per-vacancy views (a new daily counter), applications,
--                       interviews and hires over a window.
--
-- Clients still cannot write boost columns: `plan_highlight_job` sets them
-- under the same `app.applying_promotion` flag `apply_promotion` uses. While
-- the switch is off nothing here is sold, so the highlight refuses (a plan
-- feature with no plan), the shortlists and analytics are open to every
-- owner (as `user_has_entitlement` reads them) and nobody is premium.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. Plan highlight: Brend / Premium without a per-listing payment
-- ---------------------------------------------------------------------------
create table if not exists public.plan_highlight_log (
  employer_id uuid not null references public.profiles(id) on delete cascade,
  job_id      uuid not null references public.jobs(id) on delete cascade,
  kind        text not null check (kind in ('brand', 'premium')),
  created_at  timestamptz not null default now(),
  primary key (job_id)
);
create index if not exists plan_highlight_log_employer_idx
  on public.plan_highlight_log (employer_id, created_at);
alter table public.plan_highlight_log enable row level security;
revoke all on public.plan_highlight_log from anon, authenticated;

-- Lights up one of the caller's open vacancies with the best look the plan
-- gives: Premium with `premium_listings`, else Brend within the month's
-- `brand_listings`. A vacancy already lit (by a plan or a paid tier) at that
-- level or above is returned as it is and not counted again. The highlight
-- lasts as long as the vacancy (its expiry, else 30 days).
create or replace function public.plan_highlight_job(p_job_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me    uuid := auth.uid();
  v_job   public.jobs%rowtype;
  v_kind  text;
  v_limit int;
  v_used  int;
begin
  if v_me is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select j.* into v_job
    from public.jobs j
    join public.companies c on c.id = j.company_id
   where j.id = p_job_id
     and public.is_job_owner(j.id)
     and c.blocked_at is null
   for update of j;
  if not found then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if v_job.status <> 'open' or v_job.blocked_at is not null then
    raise exception 'job_not_open' using errcode = 'P0001';
  end if;
  if not public.subscriptions_enabled() then
    raise exception 'entitlement_required' using errcode = 'P0001',
      hint = 'brand_listings';
  end if;

  if public.user_has_entitlement(v_me, 'premium_listings') then
    v_kind := 'premium';
  elsif public.user_has_entitlement(v_me, 'brand_listings') then
    v_kind := 'brand';
  else
    raise exception 'entitlement_required' using errcode = 'P0001',
      hint = 'brand_listings';
  end if;

  -- Already at this level or above (and still running): nothing to spend.
  if v_job.boosted_until is not null and v_job.boosted_until > now()
     and (v_job.boost_kind = 'premium'
          or (v_job.boost_kind = 'brand' and v_kind = 'brand')) then
    return v_job.boost_kind;
  end if;

  if v_kind = 'brand' then
    v_limit := public.user_entitlement_limit(v_me, 'brand_listings');
    if v_limit is not null then
      perform pg_advisory_xact_lock(hashtext('plan_highlight:' || v_me::text));
      select count(*) into v_used
        from public.plan_highlight_log
       where employer_id = v_me
         and kind = 'brand'
         and created_at >= public._plan_month_start();
      if v_used >= v_limit then
        raise exception 'brand_listing_limit' using errcode = 'P0001',
          hint = v_limit::text;
      end if;
    end if;
  end if;

  perform set_config('app.applying_promotion', '1', true);
  update public.jobs
     set boost_kind = v_kind,
         boosted_until = greatest(
           coalesce(expires_at, now() + interval '30 days'),
           now() + interval '1 day')
   where id = p_job_id;
  perform set_config('app.applying_promotion', '0', true);

  insert into public.plan_highlight_log (employer_id, job_id, kind)
  values (v_me, p_job_id, v_kind)
  on conflict (job_id) do update
    set employer_id = excluded.employer_id,
        kind        = excluded.kind,
        created_at  = now();
  return v_kind;
end;
$$;

revoke all on function public.plan_highlight_job(uuid) from public, anon;
grant execute on function public.plan_highlight_job(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. my_employer_quota(): + Brend highlights this month
-- ---------------------------------------------------------------------------
create or replace function public.my_employer_quota()
returns table (key text, used int, quota int)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me    uuid := auth.uid();
  v_start timestamptz := public._plan_month_start();
begin
  if v_me is null then
    return;
  end if;
  return query
    select 'candidate_contacts'::text,
           (select count(*)::int from public.candidate_contact_log l
             where l.employer_id = v_me and l.created_at >= v_start),
           public.user_entitlement_limit(v_me, 'candidate_contacts')
    union all
    select 'candidate_invites'::text,
           (select count(*)::int from public.candidate_invite_log l
             where l.employer_id = v_me and l.created_at >= v_start),
           public.user_entitlement_limit(v_me, 'candidate_invites')
    union all
    select 'brand_listings'::text,
           (select count(*)::int from public.plan_highlight_log l
             where l.employer_id = v_me and l.kind = 'brand'
               and l.created_at >= v_start),
           case
             when not public.subscriptions_enabled() then 0
             when public.user_has_entitlement(v_me, 'premium_listings') then null
             else coalesce(public.user_entitlement_limit(v_me, 'brand_listings'),
                           case when public.user_has_entitlement(v_me, 'brand_listings')
                                then null else 0 end)
           end;
end;
$$;

revoke all on function public.my_employer_quota() from public, anon;
grant execute on function public.my_employer_quota() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Shortlists: vetted (experienced, strong match) and verified
-- ---------------------------------------------------------------------------
-- Built on recommended_candidates (0093), which already checks ownership and
-- returns no contact details. "Vetted" = a match score of 3 or more and work
-- experience on the résumé (an experience row or a stated level above none).
-- `p_verified` narrows it to workers whose documents were checked and needs
-- `verified_shortlist`.
create or replace function public.shortlist_candidates(
  p_job_id   uuid,
  p_verified boolean default false
) returns table (
  id uuid,
  full_name text,
  headline text,
  avatar_url text,
  city text,
  worker_verified boolean,
  availability text,
  score int,
  same_city boolean,
  role_match boolean,
  skills_matched int
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not public.is_job_owner(p_job_id) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if not public.user_has_entitlement(v_me, 'vetted_shortlist') then
    raise exception 'entitlement_required' using errcode = 'P0001',
      hint = 'vetted_shortlist';
  end if;
  if p_verified and not public.user_has_entitlement(v_me, 'verified_shortlist') then
    raise exception 'entitlement_required' using errcode = 'P0001',
      hint = 'verified_shortlist';
  end if;

  return query
    select r.id, r.full_name, r.headline, r.avatar_url, r.city,
           r.worker_verified, r.availability, r.score, r.same_city,
           r.role_match, r.skills_matched
      from public.recommended_candidates(p_job_id) r
      join public.profiles p on p.id = r.id
     where r.score >= 3
       and (exists (select 1 from public.experiences e where e.profile_id = r.id)
            or coalesce(p.experience_level, 'none') <> 'none')
       and (not p_verified or r.worker_verified)
     order by r.score desc, r.worker_verified desc, r.full_name;
end;
$$;

revoke all on function public.shortlist_candidates(uuid, boolean) from public, anon;
grant execute on function public.shortlist_candidates(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Premium employer badge
-- ---------------------------------------------------------------------------
-- Public: whether a company's owner is on a plan with `premium_employer`.
-- False while subscriptions are off (the helper would say yes to everyone).
create or replace function public.is_premium_employer(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.subscriptions_enabled()
     and coalesce((
       select public.user_has_entitlement(c.owner_id, 'premium_employer')
         from public.companies c
        where c.id = p_company_id
          and c.owner_id is not null
          and c.blocked_at is null
     ), false);
$$;

revoke all on function public.is_premium_employer(uuid) from public;
grant execute on function public.is_premium_employer(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Vacancy views and analytics
-- ---------------------------------------------------------------------------
-- A daily counter per vacancy (Tashkent day). `log_job_view` is called by
-- both clients when a job page opens; the owner's own views and closed or
-- blocked vacancies are not counted. Anyone may call it, so the figure is a
-- page-open count, not a count of people.
create table if not exists public.job_view_days (
  job_id uuid not null references public.jobs(id) on delete cascade,
  day    date not null,
  views  int  not null default 0,
  primary key (job_id, day)
);
alter table public.job_view_days enable row level security;
revoke all on public.job_view_days from anon, authenticated;

create or replace function public.log_job_view(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.jobs j
     where j.id = p_job_id and j.status = 'open' and j.blocked_at is null
  ) then
    return;
  end if;
  if auth.uid() is not null and public.is_job_owner(p_job_id) then
    return;
  end if;
  insert into public.job_view_days (job_id, day, views)
  values (p_job_id, (now() at time zone 'Asia/Tashkent')::date, 1)
  on conflict (job_id, day) do update
    set views = public.job_view_days.views + 1;
end;
$$;

revoke all on function public.log_job_view(uuid) from public;
grant execute on function public.log_job_view(uuid) to anon, authenticated;

-- The caller's vacancies over the last `p_days` days (1–90): views,
-- applications, interviews and hires each, plus the daily totals. Needs
-- `analytics`.
create or replace function public.employer_analytics(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me    uuid := auth.uid();
  v_days  int := least(greatest(coalesce(p_days, 30), 1), 90);
  v_from  date;
  v_since timestamptz;
  v_jobs  jsonb;
  v_daily jsonb;
begin
  if v_me is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not public.user_has_entitlement(v_me, 'analytics') then
    raise exception 'entitlement_required' using errcode = 'P0001',
      hint = 'analytics';
  end if;
  v_from  := (now() at time zone 'Asia/Tashkent')::date - (v_days - 1);
  v_since := v_from::timestamp at time zone 'Asia/Tashkent';

  with mine as (
    select j.id, j.title, j.status, j.posted_at
      from public.jobs j
      join public.companies c on c.id = j.company_id
     where c.owner_id = v_me or j.posted_by = v_me
  ),
  per_job as (
    select m.id, m.title, m.status, m.posted_at,
           coalesce((select sum(v.views) from public.job_view_days v
                      where v.job_id = m.id and v.day >= v_from), 0)::int as views,
           (select count(*) from public.applications a
             where a.job_id = m.id and a.applied_at >= v_since)::int as applications,
           (select count(distinct h.application_id)
              from public.application_status_history h
              join public.applications a on a.id = h.application_id
             where a.job_id = m.id and h.status = 'interview'
               and h.changed_at >= v_since)::int as interviews,
           (select count(distinct h.application_id)
              from public.application_status_history h
              join public.applications a on a.id = h.application_id
             where a.job_id = m.id and h.status = 'hired'
               and h.changed_at >= v_since)::int as hired
      from mine m
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'job_id', id, 'title', title, 'status', status,
           'posted_at', posted_at, 'views', views,
           'applications', applications, 'interviews', interviews,
           'hired', hired)
         order by views desc, applications desc, posted_at desc nulls last),
         '[]'::jsonb)
    into v_jobs
    from per_job
   where views > 0 or applications > 0 or status = 'open';

  select coalesce(jsonb_agg(jsonb_build_object(
           'day', d.day, 'views', d.views, 'applications', d.applications)
         order by d.day), '[]'::jsonb)
    into v_daily
    from (
      select g.day::date as day,
             coalesce((select sum(v.views) from public.job_view_days v
                        join public.jobs j on j.id = v.job_id
                        join public.companies c on c.id = j.company_id
                       where v.day = g.day::date
                         and (c.owner_id = v_me or j.posted_by = v_me)), 0)::int as views,
             (select count(*) from public.applications a
               join public.jobs j on j.id = a.job_id
               join public.companies c on c.id = j.company_id
              where (c.owner_id = v_me or j.posted_by = v_me)
                and (a.applied_at at time zone 'Asia/Tashkent')::date = g.day::date
             )::int as applications
        from generate_series(v_from, v_from + (v_days - 1), interval '1 day') g(day)
    ) d;

  return jsonb_build_object('days', v_days, 'from', v_from,
                            'jobs', v_jobs, 'daily', v_daily);
end;
$$;

revoke all on function public.employer_analytics(int) from public, anon;
grant execute on function public.employer_analytics(int) to authenticated;
