-- 0099_feed_aggregates.sql
-- Server-side aggregates over the open feed.
--
-- The web client built its trade counts, region snapshots, marketplace stats
-- and region dropdown by downloading feed rows and tallying them in Node,
-- with `.limit(20000)`. Supabase's PostgREST caps every response at
-- `db-max-rows` (1000 by default), so past 1000 open vacancies every one of
-- those numbers was silently wrong. Examples: the trade counts on the home
-- page, the "N open vacancies" on the employer page, and a region dropdown
-- missing cities. At thousands of postings a day the cap is hit almost
-- immediately.
--
-- Each function counts in Postgres and returns one row per group. All are
-- SECURITY INVOKER (the default), over `job_feed` (itself security_invoker),
-- with the same explicit `status = 'open'` every seeker read uses. The caller
-- therefore sees exactly what the feed would have shown them, just counted
-- correctly. They are read-only, so execute is granted to anon.

-- Open vacancies per category name, optionally limited to a place. A place
-- matches the job's region, district or typed city, mirroring the web's
-- regionFilter (lib/data/regions.ts).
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
     and jf.category_name is not null
     and (
       p_places is null
       or jf.region = any (p_places)
       or jf.district = any (p_places)
       or jf.city = any (p_places)
     )
   group by jf.category_name
$$;

-- The employer page's proof figures. A region counts once per distinct
-- lower-cased region, falling back to the city when no region is set, as
-- before.
create or replace function public.feed_marketplace_stats()
returns table (open_jobs bigint, hiring_companies bigint, active_regions bigint)
language sql
stable
set search_path = public
as $$
  select count(*)::bigint,
         count(distinct jf.company_id)::bigint,
         count(distinct lower(btrim(coalesce(jf.region, jf.city))))::bigint
    from public.job_feed jf
   where jf.status = 'open'
$$;

-- Cities that have open vacancies, busiest first (the search dropdowns).
create or replace function public.feed_city_counts(p_limit int default 200)
returns table (city text, open_jobs bigint)
language sql
stable
set search_path = public
as $$
  select btrim(jf.city), count(*)::bigint
    from public.job_feed jf
   where jf.status = 'open'
     and jf.city is not null
     and btrim(jf.city) <> ''
   group by btrim(jf.city)
   order by count(*) desc, btrim(jf.city)
   limit greatest(1, least(coalesce(p_limit, 200), 1000))
$$;

revoke all on function public.feed_category_counts(text[]) from public;
revoke all on function public.feed_marketplace_stats() from public;
revoke all on function public.feed_city_counts(int) from public;
grant execute on function public.feed_category_counts(text[]) to anon, authenticated;
grant execute on function public.feed_marketplace_stats() to anon, authenticated;
grant execute on function public.feed_city_counts(int) to anon, authenticated;
