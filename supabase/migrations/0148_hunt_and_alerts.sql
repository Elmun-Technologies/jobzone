-- The same dismissal must hold during discovery, a later invite click,
-- and the next alert run. Invitations and job alerts are separate actions.
create index if not exists saved_alert_by_recipient_job on public.notifications(recipient_id,(data->>'job_id'))
 where type='job_match' and data->>'source'='saved_search';

create or replace function public.local_candidates(
  p_job_id uuid, p_region text default null, p_district text default null
) returns table (
  id uuid, full_name text, headline text, avatar_url text, city text,
  worker_verified boolean, availability text, score int, same_city boolean,
  role_match boolean, skills_matched int, location_level int,
  desired_region text, desired_district text
)
language sql stable security definer set search_path = pg_catalog as $$
  with job as materialized (
    select j.id, j.title, j.skills_required, public._local_places() as dict,
           j.region, j.district, j.city,
           nullif(btrim(concat_ws(' ', j.region, j.district, j.city)), '') is null as use_fallback
      from public.jobs j
      join public.companies c on c.id = j.company_id
      join public.profiles owner_profile on owner_profile.id = auth.uid()
     where j.id = p_job_id and public.is_job_owner(j.id)
       and j.status = 'open' and (j.expires_at is null or j.expires_at > now())
       and j.blocked_at is null and c.blocked_at is null and owner_profile.suspended_at is null
  ),
  target as materialized (
    select j.id, j.title, j.skills_required, j.dict,
           public._local_area(j.dict, case when j.use_fallback then p_region else j.region end,
             case when j.use_fallback then p_district else j.district end, j.city) as area
      from job j
  ),
  pool as materialized (
    select p.id, p.full_name, p.headline, p.avatar_url, p.city, p.desired_region, p.desired_district,
           (p.worker_verified_at is not null) as worker_verified, p.availability,
           public._local_level(j.area, public._local_area(
             j.dict, p.desired_region, p.desired_district, p.city)) as location_level,
           public.title_matches_positions(j.title, p.headline, p.desired_positions) as headline_match,
           exists (
             select from public.experiences e
              where e.profile_id = p.id and length(btrim(e.title)) >= 3
                and public.title_matches_positions(j.title,e.title,null)
           ) as exp_match,
           (
             select count(*) from public.profile_skills ps
               join public.skills s on s.id = ps.skill_id
              where ps.profile_id = p.id and exists (
                select from unnest(j.skills_required) req
                 where lower(btrim(req)) = lower(btrim(s.name))
              )
           )::int as skills_matched
      from target j cross join public.profiles p
     where p.role = 'job_seeker' and p.id <> auth.uid()
       and p.is_open_to_work and p.suspended_at is null
       and not exists (select from public.dismissed_jobs dj where dj.profile_id=p.id and dj.job_id=j.id)
       and not exists (select from public.applications a
                        where a.job_id = j.id and a.applicant_id = p.id)
       and not exists (select from public.candidate_invite_log l
                        where l.job_id = j.id and l.candidate_id = p.id)
       and not exists (select from public.notifications n
                        where n.recipient_id = p.id and n.type = 'job_match'
                          and n.data->>'job_id' = j.id::text and n.data->>'invited' = 'true')
  ),
  scored as (
    select p.*, (
             case p.location_level when 2 then 3 when 1 then 2 else 0 end
             + case when p.headline_match then 3 else 0 end
             + case when p.exp_match then 2 else 0 end
             + least(p.skills_matched, 3)
           ) as score
      from pool p
  )
  select s.id, s.full_name, s.headline, s.avatar_url, s.city, s.worker_verified, s.availability,
         s.score, s.location_level > 0, s.headline_match or s.exp_match, s.skills_matched,
         s.location_level, s.desired_region, s.desired_district
    from scored s
   where s.score > 0
   order by s.score desc, (s.headline_match or s.exp_match) desc, s.location_level desc,
            (public.subscriptions_enabled()
             and public.user_has_entitlement(s.id, 'resume_priority')) desc,
            s.worker_verified desc, s.full_name, s.id
   limit 24;
$$;
revoke all on function public.local_candidates(uuid,text,text) from public, anon;
grant execute on function public.local_candidates(uuid,text,text) to authenticated;

create or replace function public.invite_candidate(
  p_job_id    uuid,
  p_candidate uuid
) returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_uid     uuid := auth.uid();
  v_title   text;
  v_company text;
  v_limit   int;
begin
  if v_uid is null or not public.is_job_owner(p_job_id) then
    raise exception 'not authorized';
  end if;
  if p_candidate is null or p_candidate = v_uid then
    raise exception 'cannot_invite_self';
  end if;

  select j.title, c.name
    into v_title, v_company
    from public.jobs j
    join public.companies c on c.id = j.company_id
   where j.id = p_job_id
     and j.status = 'open'
     and j.blocked_at is null
     and (j.expires_at is null or j.expires_at > now())
     and c.blocked_at is null;

  if v_title is null then
    raise exception 'job_not_open';
  end if;

  if not exists (
    select 1
      from public.profiles p
     where p.id = p_candidate
       and p.role = 'job_seeker' and p.is_open_to_work and p.suspended_at is null
       and not exists(select from public.dismissed_jobs d where d.profile_id=p.id and d.job_id=p_job_id)
       for share of p
  ) then
    raise exception 'candidate_not_available';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_job_id::text || ':' || p_candidate::text, 0)
  );

  if exists (
    select 1
      from public.applications a
     where a.job_id = p_job_id
       and a.applicant_id = p_candidate
       and a.current_status <> 'withdrawn'
  ) then
    return;
  end if;

  if exists (
    select 1
      from public.notifications n
     where n.recipient_id = p_candidate
       and n.type = 'job_match'
       and n.data->>'job_id' = p_job_id::text
       and n.data->>'invited' = 'true'
  ) then
    return;
  end if;

  v_limit := public.user_entitlement_limit(v_uid, 'candidate_invites');
  if v_limit is not null then
    perform pg_advisory_xact_lock(hashtextextended('invites:' || v_uid::text, 0));
    if (select count(*) from public.candidate_invite_log l
         where l.employer_id = v_uid
           and l.created_at >= public._plan_month_start()) >= v_limit then
      raise exception using errcode = 'P0001', message = 'candidate_invite_limit',
        hint = v_limit::text;
    end if;
  end if;
  insert into public.candidate_invite_log (employer_id, job_id, candidate_id)
  values (v_uid, p_job_id, p_candidate)
  on conflict (job_id, candidate_id) do nothing;
  if not found then return; end if;

  insert into public.notifications (recipient_id, type, title, body, data)
  values (
    p_candidate,
    'job_match',
    'Ish taklifi',
    v_company || ' sizni "' || v_title || '" lavozimiga taklif qilmoqda.',
    jsonb_build_object(
      'job_id', p_job_id,
      'invited', true,
      'company', v_company,
      'title', v_title
    )
  );
end;
$$;

revoke all on function public.invite_candidate(uuid, uuid) from public, anon;
grant execute on function public.invite_candidate(uuid, uuid) to authenticated;

create or replace function public.run_saved_search_alerts()
  returns integer
  language plpgsql
  security definer
  set search_path = pg_catalog, public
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

  with active_searches as materialized (
    select
      ss.id,
      ss.name,
      ss.profile_id,
      ss.last_alerted_at,
      ss.daily_pay,ss.filters as f,
      nullif(btrim(coalesce(ss.city, '')), '') as city,
      public.job_search_patterns(ss.keywords) as patterns
    from public.saved_searches ss
    join _due_searches d on d.id = ss.id
    join public.profiles recipient on recipient.id=ss.profile_id and recipient.suspended_at is null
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
     and ss.daily_pay = (j.salary_period is not distinct from 'day')
     and j.blocked_at is null
     and (j.expires_at is null or j.expires_at > v_now)
     and j.posted_at > ss.last_alerted_at
     and j.posted_at <= v_now
    join public.companies c
      on c.id = j.company_id
     and c.blocked_at is null
    join private.job_discovery idx on idx.job_id=j.id
    left join public.job_categories cat on cat.id = j.category_id
    where (ss.city is not null or ss.patterns is not null or ss.f-array['sort','view','currency','near']<>'{}'::jsonb)
      and j.posted_by is distinct from ss.profile_id
      and not exists(select from public.applications a where a.job_id=j.id and a.applicant_id=ss.profile_id)
      and not exists(select from public.notifications n where n.recipient_id=ss.profile_id
        and n.type='job_match' and n.data->>'job_id'=j.id::text and n.data->>'source'='saved_search')
      and not exists (
        select 1 from public.dismissed_jobs d
        where d.profile_id = ss.profile_id and d.job_id = j.id
      )
      and (ss.city is null or j.city = ss.city)
      and (not ss.f ? 'region' or j.region=ss.f->>'region')
      and (not ss.f ? 'category' or cat.name=ss.f->>'category')
      and (not ss.f ? 'jobType' or j.job_type=ss.f->>'jobType')
      and (not ss.f ? 'workingModel' or j.working_model=ss.f->>'workingModel')
      and (not ss.f ? 'experienceLevel' or j.experience_level=ss.f->>'experienceLevel')
      and (not ss.f ? 'schedule' or j.schedule_pattern=ss.f->>'schedule')
      and (not ss.f ? 'jobTypes' or (ss.f->'jobTypes') ? j.job_type)
      and (not ss.f ? 'workingModels' or (ss.f->'workingModels') ? j.working_model)
      and (not ss.f ? 'experienceLevels' or (ss.f->'experienceLevels') ? j.experience_level)
      and (not ss.f ? 'schedulePatterns' or (ss.f->'schedulePatterns') ? j.schedule_pattern)
      and (not ss.f ? 'formalizations' or (ss.f->'formalizations') ? j.formalization)
      and (not ss.f ? 'salaryPeriods' or (ss.f->'salaryPeriods') ? j.salary_period)
      and (not ss.f ? 'night' or j.night_shift)
      and (not ss.f ? 'women' or j.women_friendly)
      and (not ss.f ? 'disability' or j.disability_friendly)
      and (not ss.f ? 'formal' or j.formalization='employment_contract')
      and (not ss.f ? 'verified' or c.is_verified)
      and (not ss.f ? 'salaryShown' or j.salary_min is not null or j.salary_max is not null)
      and (not ss.f ? 'driverLicenses' or (ss.f->'driverLicenses') ?| j.driver_licenses)
      and (not ss.f ? 'titles' or exists(select from jsonb_array_elements_text(ss.f->'titles') t(word) where strpos(public.fold_job_search(j.title),public.fold_job_search(word))>0))
      and (not ss.f ? 'postedWithin' or j.posted_at>=v_now-least(36500,(ss.f->>'postedWithin')::numeric)*interval '1 day')
      and (not ss.f ? 'salaryMin' or (j.currency=coalesce(ss.f->>'currency','UZS') and greatest(j.salary_min,j.salary_max)>=(ss.f->>'salaryMin')::numeric))
      and (not ss.f ? 'salaryMax' or (j.currency=coalesce(ss.f->>'currency','UZS') and least(j.salary_min,j.salary_max)<=(ss.f->>'salaryMax')::numeric))
      and (not ss.f ? 'r' or (ss.f ? 'near' and j.lat is not null and j.lng is not null and 6371*acos(least(1.0,greatest(-1.0,sin(radians(j.lat))*sin(radians(split_part(ss.f->>'near',',',1)::float8))+cos(radians(j.lat))*cos(radians(split_part(ss.f->>'near',',',1)::float8))*cos(radians(j.lng-split_part(ss.f->>'near',',',2)::float8))))) <= (ss.f->>'r')::float8))
      and (ss.patterns is null or
           idx.search_text like all (ss.patterns))
  ),
  -- One notification per recipient and vacancy, even for overlapping
  -- subscriptions. Retain separate search watermarks and the newest content.
  unique_matches as (
    select distinct on (profile_id,job_id) *
      from matches order by profile_id,job_id,ss_id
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
    from unique_matches m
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
revoke all on function public.run_saved_search_alerts() from public, anon, authenticated;
grant execute on function public.run_saved_search_alerts() to service_role;
