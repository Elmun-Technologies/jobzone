-- Daily pay is an explicit discovery mode. Only the rate unit 'day'
-- belongs there. Keep shift/hour/task jobs, unknown periods and monthly
-- jobs paid out every day in general results. Existing rows are untouched.
-- Both modes require a real keyword or city (0092) and count toward the
-- same saved-search quota. An older client omitting the field saves general.
alter table public.saved_searches
  add column daily_pay boolean not null default false;

-- 0130: scope the job join, preserving cadence, exclusions, and watermarks.
-- Following a particular company is a separate choice and covers all jobs.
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
      ss.daily_pay,
      nullif(btrim(coalesce(ss.city, '')), '') as city,
      public.job_search_patterns(ss.keywords) as patterns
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
     and ss.daily_pay = (j.salary_period is not distinct from 'day')
     and j.blocked_at is null
     and (j.expires_at is null or j.expires_at > v_now)
     and j.posted_at > ss.last_alerted_at
     and j.posted_at <= v_now
    join public.companies c
      on c.id = j.company_id
     and c.blocked_at is null
    left join public.job_categories cat on cat.id = j.category_id
    where (ss.city is not null or ss.patterns is not null)
      and j.posted_by is distinct from ss.profile_id
      and not exists (
        select 1 from public.dismissed_jobs d
        where d.profile_id = ss.profile_id and d.job_id = j.id
      )
      and (ss.city is null or j.city = ss.city)
      and (ss.patterns is null or
           public.fold_job_search(concat_ws(' ', j.title, c.name, cat.name)) like all (ss.patterns))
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
revoke all on function public.run_saved_search_alerts() from public, anon, authenticated;
grant execute on function public.run_saved_search_alerts() to service_role;

-- 0099: category and city counts describe general discovery. Marketplace
-- totals still reflect all open vacancies, including the dedicated daily feed.
create or replace function public.feed_category_counts(
  p_places text[] default null
) returns table (category_name text, open_jobs bigint)
language sql
stable
set search_path = public
as $$
  select jf.category_name, count(*)::bigint
    from public.job_feed jf
   where jf.status = 'open'
     and jf.salary_period is distinct from 'day'
     and jf.category_name is not null
     and (
       p_places is null
       or jf.region = any (p_places)
       or jf.district = any (p_places)
       or jf.city = any (p_places)
     )
   group by jf.category_name
$$;

-- Keep the old category signature unambiguous for PostgREST clients.
create function public.daily_category_counts(
  p_places text[] default null
) returns table (category_name text, open_jobs bigint)
language sql stable security invoker
set search_path = pg_catalog
as $$
  select jf.category_name, count(*)::bigint
    from public.job_feed jf
   where jf.status = 'open'
     and jf.salary_period = 'day'
     and jf.category_name is not null
     and (
       p_places is null
       or jf.region = any (p_places)
       or jf.district = any (p_places)
       or jf.city = any (p_places)
     )
   group by jf.category_name
$$;
revoke all on function public.daily_category_counts(text[]) from public;
grant execute on function public.daily_category_counts(text[]) to anon, authenticated;

create or replace function public.feed_city_counts(p_limit int default 200)
returns table (city text, open_jobs bigint)
language sql
stable
set search_path = public
as $$
  select btrim(jf.city), count(*)::bigint
    from public.job_feed jf
   where jf.status = 'open'
     and jf.salary_period is distinct from 'day'
     and jf.city is not null
     and btrim(jf.city) <> ''
   group by btrim(jf.city)
   order by count(*) desc, btrim(jf.city)
   limit greatest(1, least(coalesce(p_limit, 200), 1000))
$$;
revoke all on function public.feed_category_counts(text[]) from public;
revoke all on function public.feed_city_counts(int) from public;
grant execute on function public.feed_category_counts(text[]) to anon, authenticated;
grant execute on function public.feed_city_counts(int) to anon, authenticated;

-- 0093 and 0131: filter before ranking and LIMIT, so a run of recent or
-- nearby daily jobs cannot crowd ordinary recommendations off the page.
create or replace function public.recommended_jobs()
returns setof public.job_feed
language sql stable
set search_path = public as $$
  with me as (
    select p.id as uid, p.city, p.headline,
           p.desired_positions, p.desired_region, p.desired_district
    from public.profiles p
    where p.id = auth.uid()
  )
  select jf.*
  from public.job_feed jf
  cross join me
  cross join lateral (
    select (
        public.location_match_score(
          jf.region, jf.district, jf.city,
          me.desired_region, me.desired_district, me.city
        )
      + (case when public.title_matches_positions(
                     jf.title, me.headline, me.desired_positions)
              then 3 else 0 end)
      + (case when exists (
            select 1 from public.experiences e
            where e.profile_id = me.uid
              and length(coalesce(btrim(e.title), '')) >= 3
              and jf.title ilike '%' || public._escape_ilike(btrim(e.title)) || '%' escape '\'
          ) then 2 else 0 end)
      + least((
            select count(*) from public.profile_skills ps
            join public.skills s on s.id = ps.skill_id
            where ps.profile_id = me.uid
              and exists (
                select 1 from unnest(jf.skills_required) req
                where lower(btrim(req)) = lower(btrim(s.name))
              )
          )::int, 3)
    ) as score
  ) sc
  where jf.status = 'open'
    and jf.salary_period is distinct from 'day'
    and sc.score > 0
    and not exists (
      select 1 from public.applications a
      where a.job_id = jf.id and a.applicant_id = me.uid
    )
    and not exists (
      select 1 from public.dismissed_jobs d
      where d.job_id = jf.id and d.profile_id = me.uid
    )
  order by sc.score desc, jf.boost_active desc, jf.posted_at desc nulls last
  limit 30;
$$;
revoke all on function public.recommended_jobs() from public, anon;
grant execute on function public.recommended_jobs() to authenticated;

create or replace function public.local_recommended_jobs(
  p_region text, p_district text default null,
  p_lat double precision default null, p_lng double precision default null
) returns setof public.job_feed
language sql stable security invoker set search_path = pg_catalog as $$
  with names as materialized (select public._local_places() as dict),
  me as materialized (
    select p.id, p.city, p.headline, p.desired_positions, p.desired_region, p.desired_district,
           dict, public._local_area(dict, p_region, p_district, null) as area
      from public.profiles p cross join names
     where p.id = auth.uid() and p.suspended_at is null
  )
  select f.*
    from public.job_feed f cross join me
    cross join lateral (
      select (
        public.location_match_score(f.region, f.district, f.city,
          me.desired_region, me.desired_district, me.city)
        + (case when public.title_matches_positions(f.title, me.headline, me.desired_positions)
                then 3 else 0 end)
        + (case when exists (
            select 1 from public.experiences e
             where e.profile_id = me.id and length(btrim(e.title)) >= 3
               and f.title ilike '%' || public._escape_ilike(btrim(e.title)) || '%' escape '\'
          ) then 2 else 0 end)
        + least((
            select count(*) from public.profile_skills ps
              join public.skills s on s.id = ps.skill_id
             where ps.profile_id = me.id
               and exists (select from unnest(f.skills_required) req
                            where lower(btrim(req)) = lower(btrim(s.name)))
          )::int, 3)
      ) as score
    ) sc
   where f.status = 'open' and sc.score > 0
     and f.salary_period is distinct from 'day'
     and not exists (select from public.applications a
                      where a.job_id = f.id and a.applicant_id = me.id)
     and not exists (select from public.dismissed_jobs d
                      where d.job_id = f.id and d.profile_id = me.id)
   order by public._local_job_tier(me.area,
              public._local_area(me.dict, f.region, f.district, f.city),
              p_lat, p_lng, f.lat, f.lng) desc,
            sc.score desc, f.boost_active desc, f.posted_at desc nulls last, f.id
   limit 30;
$$;
revoke all on function public.local_recommended_jobs(text,text,float8,float8) from public, anon;
grant execute on function public.local_recommended_jobs(text,text,float8,float8) to authenticated;

-- 0119: collections are general discovery too. Keep all plan checks.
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
       and j.salary_period is distinct from 'day'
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

-- 0119: recommended_jobs() narrows the initial list. A concurrent edit
-- may still change the unit between ranking and the individual application.
-- Recheck under the same row lock as the ordinary application guard (0088).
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
      perform 1 from public.jobs j
       where j.id = r.id and j.salary_period is distinct from 'day'
       for update;
      if not found then continue; end if;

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
