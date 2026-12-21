-- 0130: the two clients and saved alerts search one live, folded document.
-- Nothing is stored on a job: renamed employers/categories are found immediately.
-- Only keyword reads use the view, so normal browse reads pay no folding cost.
--
-- Keep foldJobSearch in search-term.ts and search_term.dart in sync. Handle
-- uppercase Cyrillic explicitly for databases with the C locale. One-letter
-- substitutions use translate; the trailing punctuation and signs are dropped.
create function public.fold_job_search(raw text)
returns text language sql immutable parallel safe strict
set search_path = pg_catalog
as $$
  select regexp_replace(
    replace(replace(replace(replace(replace(replace(replace(
      translate(
        translate(raw,
          'ABCDEFGHIJKLMNOPQRSTUVWXYZАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯЎҚҒҲ',
          'abcdefghijklmnopqrstuvwxyzабвгдеёжзийклмнопрстуфхцчшщъыьэюяўқғҳ'),
        'абвгдежзийклмнопрстуфхыэўқғҳъь''‘’ʻʼ`´ʹ′＇',
        'abvgdejziyklmnoprstufxieoqgh'),
        'ё','yo'), 'ц','ts'), 'ч','ch'), 'ш','sh'), 'щ','shch'), 'ю','yu'), 'я','ya'),
    '\mye', 'e', 'g');
$$;
revoke all on function public.fold_job_search(text) from public;
grant execute on function public.fold_job_search(text) to anon, authenticated, service_role;

-- 0122's security-invoker view already redacts the phone and excludes
-- expired and moderated rows. Even owners get only open jobs in search.
create view public.job_search_feed with (security_invoker = true) as
select f.*, public.fold_job_search(concat_ws(' ', f.title, f.company_name, f.category_name)) as search_text
  from public.job_feed f
 where f.status = 'open';
revoke all on public.job_search_feed from public, anon, authenticated;
grant select on public.job_search_feed to anon, authenticated, service_role;

-- Mirror the clients' eight distinct keywords and 120-character input bound.
-- Keep C++ and C# meaningful and treat embedded % and _ as literal characters.
-- No patterns means no keyword constraint (city-only alerts still work).
create function public.job_search_patterns(raw text)
returns text[] language sql immutable parallel safe strict
set search_path = pg_catalog
as $$
  select array_agg('%' || replace(replace(word, '%', '\%'), '_', '\_') || '%' order by pos)
    from (
      select token[1] as word, min(i) as pos
        from regexp_matches(public.fold_job_search(left(raw, 120)) collate "C", '[a-z0-9+#%_]+', 'g')
             with ordinality as t(token, i)
       where token[1] collate "C" ~ '[a-z0-9]'
       group by token[1] order by min(i) limit 8
    ) words;
$$;
revoke all on function public.job_search_patterns(text) from public, anon, authenticated;

-- Preserve the 0119 eligibility, cadence, exclusions and watermark. Parse each
-- due search once. Each word can be found in a different field of the job.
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
