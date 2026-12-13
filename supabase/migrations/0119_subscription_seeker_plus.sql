-- ---------------------------------------------------------------------------
-- 0119_subscription_seeker_plus.sql
-- The rest of the seeker plan features (0109 catalogue), enforced by the
-- database while `platform_settings['subscriptions'].enabled` is on:
--
--   instant_alerts       saved-search alerts on every run; without it a
--                        person's matches are gathered and sent once a day.
--   resume_priority      among equally matched candidates, an employer's
--                        recommended list shows these people first.
--   premium_collections  closed collections of vacancies: high pay, premium
--                        employers, for drivers, no experience needed,
--                        women-friendly.
--   resume_broadcast     N a month: send the résumé to the best-matching open
--                        vacancies in one go (applications on the person's
--                        behalf).
--   fast_verification    a worker-verification request goes to the top of
--                        the admin queue. The request itself (new here) is
--                        open to everyone.
--
-- With the switch off every helper says yes, so alerts keep running on every
-- run, the order is unchanged and the collections are open to all, as now.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. Instant alerts: run_saved_search_alerts (0105) with a daily batch
-- ---------------------------------------------------------------------------
-- Only the gate and the watermark change: a search whose owner lacks
-- `instant_alerts` is matched once its last alert is a day old, and its
-- watermark moves only then, so no vacancy is skipped in between.
create or replace function public.run_saved_search_alerts()
  returns integer
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_now   timestamptz := now();
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('run_saved_search_alerts'));

  create temporary table if not exists _due_searches (id uuid primary key)
    on commit drop;
  truncate _due_searches;
  insert into _due_searches (id)
  select ss.id
    from public.saved_searches ss
   where ss.last_alerted_at < v_now
     and (ss.last_alerted_at <= v_now - interval '24 hours'
          or public.user_has_entitlement(ss.profile_id, 'instant_alerts'));

  with active_searches as (
    select
      ss.id,
      ss.name,
      ss.profile_id,
      ss.last_alerted_at,
      nullif(btrim(coalesce(ss.city, '')), '') as city,
      case
        when nullif(regexp_replace(coalesce(ss.keywords, ''), '[%_\\\s''‘’ʻʼ`´]+', '', 'g'), '') is null
          then null
        else regexp_replace(
          regexp_replace(btrim(ss.keywords), '([%_\\])', '\\\1', 'g'),
          '[''‘’ʻʼ`´]', '_', 'g'
        )
      end as escaped_kw
    from public.saved_searches ss
    join _due_searches d on d.id = ss.id
  ),
  matches as (
    select
      ss.id         as ss_id,
      ss.name       as ss_name,
      ss.profile_id as profile_id,
      j.id          as job_id,
      j.title       as job_title,
      c.name        as company_name,
      j.city        as city
    from active_searches ss
    join public.jobs j
      on j.status = 'open'
     and j.blocked_at is null
     and (j.expires_at is null or j.expires_at > v_now)
     and j.posted_at > ss.last_alerted_at
     and j.posted_at <= v_now
    join public.companies c
      on c.id = j.company_id
     and c.blocked_at is null
    left join public.job_categories cat on cat.id = j.category_id
    where (ss.city is not null or ss.escaped_kw is not null)
      and j.posted_by is distinct from ss.profile_id
      and not exists (
        select 1 from public.dismissed_jobs d
        where d.profile_id = ss.profile_id and d.job_id = j.id
      )
      and (ss.city is null or j.city = ss.city)
      and (
        ss.escaped_kw is null
        or j.title  ilike '%' || ss.escaped_kw || '%' escape '\'
        or c.name   ilike '%' || ss.escaped_kw || '%' escape '\'
        or cat.name ilike '%' || ss.escaped_kw || '%' escape '\'
      )
  ),
  inserted as (
    insert into public.notifications (recipient_id, type, title, body, data)
    select
      m.profile_id,
      'job_match',
      m.job_title,
      concat_ws(' · ', m.company_name, nullif(m.city, '')),
      jsonb_build_object(
        'job_id',          m.job_id,
        'saved_search_id', m.ss_id,
        'alert',           true,
        'source',          'saved_search',
        'search_name',     m.ss_name,
        'company',         m.company_name,
        'city',            m.city
      )
    from matches m
    returning 1
  )
  select count(*) into v_count from inserted;

  update public.saved_searches ss
     set last_alerted_at = v_now
    from _due_searches d
   where d.id = ss.id;

  return v_count;
end;
$$;

revoke all on function public.run_saved_search_alerts() from public;
grant execute on function public.run_saved_search_alerts() to service_role;

-- ---------------------------------------------------------------------------
-- 2. Résumé priority: recommended_candidates (0093), ties broken by plan
-- ---------------------------------------------------------------------------
create or replace function public.recommended_candidates(p_job_id uuid)
returns table (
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
language sql stable security definer set search_path = public as $$
  with job as (
    select j.id, j.title, j.city, j.region, j.district, j.skills_required
    from public.jobs j
    join public.companies c on c.id = j.company_id
    where j.id = p_job_id
      and public.is_job_owner(j.id)
      and j.blocked_at is null
      and c.blocked_at is null
  ),
  pool as (
    select
      p.id, p.full_name, p.headline, p.avatar_url, p.city,
      (p.worker_verified_at is not null) as worker_verified,
      p.availability,
      public.location_match_score(
        job.region, job.district, job.city,
        p.desired_region, p.desired_district, p.city
      ) as location_score,
      public.title_matches_positions(
        job.title, p.headline, p.desired_positions
      ) as headline_match,
      exists (
        select 1 from public.experiences e
        where e.profile_id = p.id
          and length(coalesce(btrim(e.title), '')) >= 3
          and job.title ilike '%' || public._escape_ilike(btrim(e.title)) || '%' escape '\'
      ) as exp_match,
      (
        select count(*) from public.profile_skills ps
        join public.skills s on s.id = ps.skill_id
        where ps.profile_id = p.id
          and exists (
            select 1 from unnest(job.skills_required) req
            where lower(btrim(req)) = lower(btrim(s.name))
          )
      )::int as skills_matched
    from public.profiles p, job
    where p.role = 'job_seeker'
      and p.is_open_to_work = true
      and p.suspended_at is null
      and not exists (
        select 1 from public.applications a
        where a.job_id = job.id and a.applicant_id = p.id
      )
  ),
  scored as (
    select *,
      ( location_score
      + (case when headline_match then 3 else 0 end)
      + (case when exp_match then 2 else 0 end)
      + least(skills_matched, 3) ) as score
    from pool
  ),
  ranked as (
    select s.*,
           (public.subscriptions_enabled()
            and public.user_has_entitlement(s.id, 'resume_priority')) as prio
      from scored s
     where s.score > 0
  )
  select id, full_name, headline, avatar_url, city, worker_verified, availability,
         score, (location_score > 0) as same_city,
         (headline_match or exp_match) as role_match,
         skills_matched
  from ranked
  order by score desc, prio desc, worker_verified desc, full_name
  limit 24;
$$;

revoke all on function public.recommended_candidates(uuid) from anon;
grant execute on function public.recommended_candidates(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Premium collections
-- ---------------------------------------------------------------------------
create or replace function public.premium_collection_keys()
returns text[]
language sql
immutable
as $$
  select array['high_pay', 'premium_employers', 'drivers', 'no_experience',
               'women_friendly'];
$$;

-- Open vacancies of one collection, newest first (ids; the clients read the
-- rows from job_feed as everywhere else). Needs `premium_collections`.
create or replace function public.premium_collection_jobs(
  p_key   text,
  p_limit int default 40
) returns setof uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_threshold numeric := public._subscription_setting('premium_salary_uzs', 5000000);
  v_usd       numeric := public._subscription_setting('usd_uzs', 12500);
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not (p_key = any (public.premium_collection_keys())) then
    raise exception 'unknown_collection' using errcode = 'P0001';
  end if;
  if not public.user_has_entitlement(auth.uid(), 'premium_collections') then
    raise exception 'entitlement_required' using errcode = 'P0001',
      hint = 'premium_collections';
  end if;

  return query
    select j.id
      from public.jobs j
      join public.companies c on c.id = j.company_id
     where j.status = 'open'
       and j.blocked_at is null
       and c.blocked_at is null
       and (j.expires_at is null or j.expires_at > now())
       and case p_key
         when 'high_pay' then
           coalesce(j.salary_period, 'month') in ('month', 'year')
           and coalesce(j.salary_max, j.salary_min)
               * case when j.currency = 'USD' then v_usd else 1 end
               / case when j.salary_period = 'year' then 12 else 1 end
               > v_threshold
         when 'premium_employers' then
           c.owner_id is not null
           and public.subscriptions_enabled()
           and public.user_has_entitlement(c.owner_id, 'premium_employer')
         when 'drivers' then cardinality(j.driver_licenses) > 0
         when 'no_experience' then coalesce(j.experience_level, 'entry') = 'entry'
         when 'women_friendly' then j.women_friendly
         else false
       end
     order by j.posted_at desc nulls last
     limit least(greatest(coalesce(p_limit, 40), 1), 100);
end;
$$;

revoke all on function public.premium_collection_jobs(text, int) from public, anon;
grant execute on function public.premium_collection_jobs(text, int) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Résumé broadcast
-- ---------------------------------------------------------------------------
create table if not exists public.resume_broadcast_log (
  application_id uuid primary key references public.applications(id) on delete cascade,
  profile_id     uuid not null references public.profiles(id) on delete cascade,
  created_at     timestamptz not null default now()
);
create index if not exists resume_broadcast_log_profile_idx
  on public.resume_broadcast_log (profile_id, created_at);
alter table public.resume_broadcast_log enable row level security;
revoke all on public.resume_broadcast_log from anon, authenticated;

-- How many the caller may still send this month: quota null = no limit.
create or replace function public.my_resume_broadcast_quota()
returns table (used int, quota int, available boolean)
language sql
stable
security definer
set search_path = public
as $$
  select (select count(*)::int from public.resume_broadcast_log l
           where l.profile_id = auth.uid()
             and l.created_at >= public._plan_month_start()),
         public.user_entitlement_limit(auth.uid(), 'resume_broadcast'),
         public.user_has_entitlement(auth.uid(), 'resume_broadcast')
   where auth.uid() is not null;
$$;

revoke all on function public.my_resume_broadcast_quota() from public, anon;
grant execute on function public.my_resume_broadcast_quota() to authenticated;

-- Sends the caller's résumé to up to `p_count` (1–10) of their best-matching
-- open vacancies (recommended_jobs), as ordinary applications: every
-- application rule still applies (screening answers, early access, imported
-- vacancies), and a vacancy that refuses is skipped. Returns how many went.
create or replace function public.broadcast_resume(p_count int default 5)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me     uuid := auth.uid();
  v_limit  int;
  v_used   int;
  v_want   int := least(greatest(coalesce(p_count, 5), 1), 10);
  v_sent   int := 0;
  v_app    uuid;
  r        record;
begin
  if v_me is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p
                  where p.id = v_me and p.role = 'job_seeker'
                    and p.suspended_at is null) then
    raise exception 'not_a_seeker' using errcode = 'P0001';
  end if;
  if not public.user_has_entitlement(v_me, 'resume_broadcast') then
    raise exception 'entitlement_required' using errcode = 'P0001',
      hint = 'resume_broadcast';
  end if;

  perform pg_advisory_xact_lock(hashtext('resume_broadcast:' || v_me::text));
  v_limit := public.user_entitlement_limit(v_me, 'resume_broadcast');
  if v_limit is not null then
    select count(*) into v_used
      from public.resume_broadcast_log
     where profile_id = v_me and created_at >= public._plan_month_start();
    if v_used >= v_limit then
      raise exception 'resume_broadcast_limit' using errcode = 'P0001',
        hint = v_limit::text;
    end if;
    v_want := least(v_want, v_limit - v_used);
  end if;

  for r in select rj.id from public.recommended_jobs() rj loop
    exit when v_sent >= v_want;
    begin
      insert into public.applications (job_id, applicant_id)
      values (r.id, v_me)
      returning id into v_app;
      insert into public.resume_broadcast_log (application_id, profile_id)
      values (v_app, v_me);
      v_sent := v_sent + 1;
    exception when others then
      -- This vacancy does not take this application (required screening
      -- answers, early access, imported, closed meanwhile): next one.
      null;
    end;
  end loop;

  return jsonb_build_object(
    'sent', v_sent,
    'remaining', case when v_limit is null then null
                      else v_limit - coalesce(v_used, 0) - v_sent end);
end;
$$;

revoke all on function public.broadcast_resume(int) from public, anon;
grant execute on function public.broadcast_resume(int) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Worker verification requests (+ fast_verification priority)
-- ---------------------------------------------------------------------------
create table if not exists public.worker_verification_requests (
  profile_id  uuid primary key references public.profiles(id) on delete cascade,
  status      text not null default 'pending'
                check (status in ('pending', 'approved', 'rejected')),
  priority    boolean not null default false,
  note        text,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  uuid references public.profiles(id) on delete set null
);
create index if not exists worker_verification_requests_queue_idx
  on public.worker_verification_requests (status, priority desc, created_at);
alter table public.worker_verification_requests enable row level security;
revoke all on public.worker_verification_requests from anon, authenticated;

-- A seeker asks for their documents to be checked. Priority comes from the
-- plan at the moment of asking; a pending request is returned as it is.
create or replace function public.request_worker_verification()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me  uuid := auth.uid();
  v_row public.worker_verification_requests%rowtype;
begin
  if v_me is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p
                  where p.id = v_me and p.role = 'job_seeker'
                    and p.suspended_at is null) then
    raise exception 'not_a_seeker' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.profiles p
              where p.id = v_me and p.worker_verified_at is not null) then
    return 'approved';
  end if;
  select * into v_row from public.worker_verification_requests
   where profile_id = v_me;
  if found and v_row.status = 'pending' then
    return 'pending';
  end if;
  insert into public.worker_verification_requests (profile_id, priority)
  values (v_me, public.subscriptions_enabled()
                and public.user_has_entitlement(v_me, 'fast_verification'))
  on conflict (profile_id) do update
    set status = 'pending', priority = excluded.priority, note = null,
        created_at = now(), decided_at = null, decided_by = null;
  return 'pending';
end;
$$;

revoke all on function public.request_worker_verification() from public, anon;
grant execute on function public.request_worker_verification() to authenticated;

-- The caller's own request: status ('none' without one), priority, when.
create or replace function public.my_worker_verification()
returns table (status text, priority boolean, created_at timestamptz, note text)
language sql
stable
security definer
set search_path = public
as $$
  select case when p.worker_verified_at is not null then 'approved'
              else coalesce(r.status, 'none') end,
         coalesce(r.priority, false), r.created_at, r.note
    from public.profiles p
    left join public.worker_verification_requests r on r.profile_id = p.id
   where p.id = auth.uid();
$$;

revoke all on function public.my_worker_verification() from public, anon;
grant execute on function public.my_worker_verification() to authenticated;

-- Admin queue: pending requests, priority first, then oldest.
create or replace function public.admin_worker_verification_queue()
returns table (
  profile_id uuid,
  full_name  text,
  headline   text,
  phone      text,
  city       text,
  priority   boolean,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return query
    select r.profile_id, p.full_name, p.headline, p.phone, p.city,
           r.priority, r.created_at
      from public.worker_verification_requests r
      join public.profiles p on p.id = r.profile_id
     where r.status = 'pending'
     order by r.priority desc, r.created_at
     limit 200;
end;
$$;

revoke all on function public.admin_worker_verification_queue() from public, anon;
grant execute on function public.admin_worker_verification_queue() to authenticated;

-- Admin decision. Approving sets the verified mark through the existing
-- audited RPC (method id_document); rejecting keeps the note for the person.
create or replace function public.admin_decide_worker_verification(
  p_profile uuid,
  p_approve boolean,
  p_note    text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  update public.worker_verification_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         note = left(v_note, 500),
         decided_at = now(),
         decided_by = auth.uid()
   where profile_id = p_profile and status = 'pending';
  if not found then
    raise exception 'no_pending_request' using errcode = 'P0001';
  end if;
  if p_approve then
    -- The admin looked at the person's documents: an ID-document check.
    perform public.admin_set_worker_verification(p_profile, 'id_document');
  else
    perform public.admin_audit('worker_verification_rejected', 'profile',
                               p_profile::text,
                               jsonb_build_object('note', v_note));
  end if;
end;
$$;

revoke all on function public.admin_decide_worker_verification(uuid, boolean, text)
  from public, anon;
grant execute on function public.admin_decide_worker_verification(uuid, boolean, text)
  to authenticated;
