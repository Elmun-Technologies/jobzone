-- Saved-search alerts match apostrophes the way both clients' search does.
--
-- Uzbek writes oʻ/gʻ with U+02BB and the tutuq belgisi with U+02BC, but most
-- keyboards type an ASCII ' and autocorrect swaps in curly quotes. Since the
-- copy in both apps moved to the proper letters, a search saved as
-- "o'qituvchi" no longer matched a vacancy titled "Oʻqituvchi" (and the other
-- way round): ILIKE compares the characters exactly.
--
-- The web (src/lib/search-term.ts) and the app (core/utils/search_term.dart)
-- now send every apostrophe variant as ILIKE's `_`. This redefines
-- run_saved_search_alerts() (last defined in 0092) with the same rule, so the
-- alert a person gets agrees with the search they saved. Nothing else in the
-- function changes.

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
        -- Nothing but wildcards, apostrophes and blanks: no keyword at all
        -- (an apostrophe alone would otherwise match every vacancy).
        when nullif(regexp_replace(coalesce(ss.keywords, ''), '[%_\\\s''‘’ʻʼ`´]+', '', 'g'), '') is null
          then null
        -- Escape the user's own %, _ and \ first, THEN turn every apostrophe
        -- variant into an unescaped _ (any one character); the other order
        -- would escape that _ back into a literal underscore.
        else regexp_replace(
          regexp_replace(btrim(ss.keywords), '([%_\\])', '\\\1', 'g'),
          '[''‘’ʻʼ`´]', '_', 'g'
        )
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
