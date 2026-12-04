-- 0092_saved_searches_alerts_and_job_status_views.sql
-- Hardens saved-search writes, saved-search & company-follow alert matchers,
-- and seeker job-record views (`my_bookmarked_jobs`, `my_applied_jobs`).
--
-- Fixes three concrete gaps across 0035, 0048, 0080, and 0084:
--   1. `public.saved_searches` accepted blank names, criteria-free rows, and
--      wildcard-only keywords (`%` / `_`), which caused `run_saved_search_alerts`
--      to match every new vacancy across the entire marketplace.
--   2. `run_saved_search_alerts()` and `run_company_follow_alerts()` (both
--      SECURITY DEFINER over `public.jobs` + `public.companies`) omitted
--      `j.blocked_at is null and c.blocked_at is null`, dismissed-job
--      exclusions, self-post exclusions on saved searches, and LIKE-wildcard
--      escaping — sending push/email alerts for moderated/blocked listings.
--   3. Moderation (0039) sets `blocked_at` without changing `jobs.status`, and
--      expiry leaves `jobs.status = 'open'` past `expires_at`. Both
--      `my_bookmarked_jobs` (0080) and `my_applied_jobs` (0048) projected raw
--      `j.status`, so web/mobile rendered expired or blocked jobs as live links
--      that 404ed on click.

-- ---------------------------------------------------------------------------
-- 1. Validate saved_searches writes
-- ---------------------------------------------------------------------------
create or replace function public.validate_saved_search_write()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_literal_kw text;
begin
  if tg_op = 'UPDATE' and new.profile_id is distinct from old.profile_id then
    raise exception 'saved_search_owner_immutable' using errcode = '42501';
  end if;

  new.name := btrim(coalesce(new.name, ''));
  new.keywords := nullif(btrim(coalesce(new.keywords, '')), '');
  new.city := nullif(btrim(coalesce(new.city, '')), '');

  if new.name = '' or char_length(new.name) > 120 then
    raise exception 'saved_search_invalid_name' using errcode = '22023';
  end if;

  if new.keywords is not null and char_length(new.keywords) > 120 then
    raise exception 'saved_search_invalid_keywords' using errcode = '22023';
  end if;

  if new.city is not null and char_length(new.city) > 120 then
    raise exception 'saved_search_invalid_city' using errcode = '22023';
  end if;

  v_literal_kw := nullif(
    regexp_replace(coalesce(new.keywords, ''), '[%_\\\s]+', '', 'g'),
    ''
  );
  if v_literal_kw is null then
    new.keywords := null;
  end if;

  if new.keywords is null and new.city is null then
    raise exception 'saved_search_empty_criteria' using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_saved_searches_validate_write on public.saved_searches;
create trigger trg_saved_searches_validate_write
  before insert or update on public.saved_searches
  for each row execute function public.validate_saved_search_write();

-- ---------------------------------------------------------------------------
-- 2. Harden saved-search and company-follow alert matchers
-- ---------------------------------------------------------------------------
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

  with active_searches as (
    select
      ss.id,
      ss.name,
      ss.profile_id,
      ss.last_alerted_at,
      nullif(btrim(coalesce(ss.city, '')), '') as city,
      case
        when nullif(regexp_replace(coalesce(ss.keywords, ''), '[%_\\\s]+', '', 'g'), '') is null
          then null
        else regexp_replace(btrim(ss.keywords), '([%_\\])', '\\\1', 'g')
      end as escaped_kw
    from public.saved_searches ss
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

  update public.saved_searches
     set last_alerted_at = v_now
   where last_alerted_at < v_now;

  return v_count;
end;
$$;

revoke all on function public.run_saved_search_alerts() from public;
grant execute on function public.run_saved_search_alerts() to service_role;

create or replace function public.run_company_follow_alerts()
  returns integer
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_now   timestamptz := now();
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('run_company_follow_alerts'));

  with matches as (
    select
      f.profile_id as profile_id,
      j.id         as job_id,
      j.title      as job_title,
      c.id         as company_id,
      c.name       as company_name,
      j.city       as city
    from public.company_follows f
    join public.companies c
      on c.id = f.company_id
     and c.blocked_at is null
    join public.jobs j
      on j.company_id = f.company_id
     and j.status = 'open'
     and j.blocked_at is null
     and (j.expires_at is null or j.expires_at > v_now)
     and j.posted_at > f.last_alerted_at
     and j.posted_at <= v_now
    where j.posted_by is distinct from f.profile_id
      and not exists (
        select 1 from public.dismissed_jobs d
        where d.profile_id = f.profile_id and d.job_id = j.id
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
        'job_id',     m.job_id,
        'company_id', m.company_id,
        'alert',      true,
        'source',     'company_follow',
        'company',    m.company_name,
        'city',       m.city
      )
    from matches m
    returning 1
  )
  select count(*) into v_count from inserted;

  update public.company_follows
     set last_alerted_at = v_now
   where last_alerted_at < v_now;

  return v_count;
end;
$$;

revoke all on function public.run_company_follow_alerts() from public;
grant execute on function public.run_company_follow_alerts() to service_role;

-- ---------------------------------------------------------------------------
-- 3. Reflect moderation block / expiry as non-open in seeker record views
-- ---------------------------------------------------------------------------
create or replace view public.my_bookmarked_jobs as
  select distinct
    j.id,
    j.title,
    case
      when j.status = 'open'
           and j.blocked_at is null
           and c.blocked_at is null
           and (j.expires_at is null or j.expires_at > now())
        then 'open'
      when j.status = 'draft' then 'draft'
      else 'closed'
    end as status,
    c.name as company_name
  from public.jobs j
  join public.companies c on c.id = j.company_id
  where exists (
    select 1 from public.bookmarks b
    where b.job_id = j.id and b.profile_id = auth.uid()
  );

revoke all on public.my_bookmarked_jobs from anon;
grant select on public.my_bookmarked_jobs to authenticated;

create or replace view public.my_applied_jobs as
  select distinct
    j.id,
    j.title,
    case
      when j.status = 'open'
           and j.blocked_at is null
           and c.blocked_at is null
           and (j.expires_at is null or j.expires_at > now())
        then 'open'
      when j.status = 'draft' then 'draft'
      else 'closed'
    end as status,
    c.name as company_name
  from public.jobs j
  join public.companies c on c.id = j.company_id
  where exists (
    select 1 from public.applications a
    where a.job_id = j.id and a.applicant_id = auth.uid()
  );

revoke all on public.my_applied_jobs from anon;
grant select on public.my_applied_jobs to authenticated;
