-- 0131. Locality is an ordering preference, never a job visibility filter.
-- The clients send a selected area and optionally a coarse point per request.
-- No coordinates are persisted or read from a candidate's profile.

-- Normalize administrative labels, keeping the capital separate from its
-- surrounding region. 0126 covers city/district spellings, 0130 both scripts.
create function public._local_key(raw text)
returns text language plpgsql immutable strict parallel safe
set search_path = pg_catalog as $$
declare
  k text := public.fold_job_search(left(raw, 120));
begin
  if k = 'toshkent shahri' then return 'toshkent'; end if;
  if k = 'toshkent viloyati' then return 'toshkentviloyati'; end if;
  k := btrim(regexp_replace(k, '[^a-z]+', ' ', 'g'));
  k := regexp_replace(k, ' (uzbekistan|ozbekiston)$', '');
  if k ~ '^t[oa]shkent (tumani?|district|rayon)$' then return 'toshkenttumani'; end if;
  k := regexp_replace(k, '\m(g|gorod|city|sh|shahar|shahri|tuman|tumani|district|rayon|rayoni|r n|respublika|respublikasi)\M', '', 'g');
  k := replace(k, ' ', '');
  if k ~ '^t[oa]shkent(skaya|skoy)?(viloyati?|vil|region|oblast|obl|province|oblasti)$'
     or k = 'tashkentskaya' then
    return 'toshkentviloyati';
  end if;
  k := regexp_replace(k, '(viloyati?|region|oblast|obl|province|oblasti)$', '');
  return case
    when k in ('', 'uzbekistan', 'remote', 'masofaviy') then null
    when k in ('samarkandskaya', 'samarkandskoy') then 'samarqand'
    when k in ('buxarskaya', 'buxarskoy') then 'buxoro'
    when k in ('andijanskaya', 'andijanskoy') then 'andijon'
    when k in ('ferganskaya', 'ferganskoy') then 'fargona'
    when k in ('namanganskaya', 'namanganskoy') then 'namangan'
    when k in ('navoiyskaya', 'navoiyskoy') then 'navoiy'
    when k in ('djizakskaya', 'djizakskoy', 'djizax') then 'jizzax'
    when k in ('sirdarinskaya', 'sirdarya', 'syrdarya') then 'sirdaryo'
    when k in ('xorezmskaya', 'xorezm', 'khorezm') then 'xorazm'
    when k in ('kashkadarinskaya', 'kashkadarya', 'kashkadaryo') then 'qashqadaryo'
    when k in ('surxandarinskaya', 'surxandarya', 'surkhandarya') then 'surxondaryo'
    when k in ('karakalpakstan', 'karakalpakiya', 'karakalpakiston', 'karakalpakistan') then 'qoraqalpogiston'
    else k
  end;
end;
$$;

-- One small dictionary per query. The fixed town centroids in 0126 group
-- spellings of the same place. Return only name keys, never coordinates or
-- access to the importer table. Only stored job pins participate in distance.
create function public._local_places()
returns jsonb language sql stable security definer
set search_path = pg_catalog as $$
  with regions as materialized (
    select region, public._local_key(region) as area from (select distinct region from public.uz_places) r
  ),
  -- District names in the clients' UZ_DISTRICTS with no centroid in 0126.
  -- Don't guess a region for the shared name Toshloq or a bare country.
  districts(area, keys) as (
    values
      ('toshkent','hamza'),
      ('toshkentviloyati','urtachirchiq ortachirchiq yuqorichirchiq zangiota oqqorgon quyichirchiq toshkenttumani'),
      ('fargona','bogdod buvayda dangara furqat oltiariq quva sox uchkoprik yozyovon qoshtepa'),
      ('andijon','baliqchi boz buloqboshi izboskan jalolquduq marhamat oltinkol paxtaobod ulugnor xojaobod'),
      ('namangan','mingbuloq norin uychi yangidaryo uchqorgon yangiqorgon'),
      ('samarqand','jomboy narpay nurobod oqdaryo pastdargom payariq tayloq qoshrabot paxtachi'),
      ('buxoro','jondor olot peshku qorovulbozor'),
      ('navoiy','konimex navbahor qiziltepa tomdi xatirchi'),
      ('qashqadaryo','dehqonobod kasbi mirishkor nishon qamashi'),
      ('surxondaryo','angor muzrabot oltinsoy qiziriq sariosiyo uzun qumqorgon bandixon'),
      ('jizzax','arnasoy baxmal forish pakhtakor yangiobod zafarobod zarbdor mirzachol sharofrashidov'),
      ('sirdaryo','boyovut mirzaobod oqoltin sardoba sayxunobod xovos'),
      ('xorazm','bogot kohnaurganch pitnak yangiariq yangibozor qoshkopir'),
      ('qoraqalpogiston','amudaryo ellikkala kegeyli moynoq qanlikol qoraozak shumanay taxtakopir')
  ),
  names as (
    select public.fold_job_search(key) as spelling, area,
           min(key collate "C") over (partition by region, lat, lng) as town
      from public.uz_places join regions using (region)
    union all
    select k, area, k from districts cross join lateral unnest(string_to_array(keys, ' ')) k
  )
  select jsonb_object_agg(spelling, jsonb_build_array(area, town) order by spelling, town) from names;
$$;

-- [region, most specific locality]. A district in a city-only legacy row
-- still resolves to that district. Explicit regions override ambiguous names.
create function public._local_area(names jsonb, region text, district text, city text)
returns text[] language plpgsql immutable parallel safe
set search_path = pg_catalog as $$
declare
  r text := public._local_key(region);
  d text := public._local_key(district);
  location_key text := coalesce(d, public._local_key(city));
  town jsonb := names -> location_key;
begin
  if r = 'toshkentviloyati' and d in ('toshkent','tashkent') then
    return array[r, 'toshkenttumani'];
  end if;
  if d is null and location_key = 'ozbekiston' then return array[r, null::text]; end if;
  r := coalesce(names -> r ->> 0, r, town ->> 0);
  -- Some older posts put just an oblast name in the city column.
  if d is null and location_key in ('toshkentviloyati', 'sirdaryo', 'xorazm',
      'qashqadaryo', 'surxondaryo', 'qoraqalpogiston') then
    return array[coalesce(r, location_key), null::text];
  end if;
  if r is null and d is not null then
    r := names -> public._local_key(city) ->> 0;
  end if;
  if r is null and location_key = 'toshloq' then return array[null::text, null::text]; end if;
  if d is null and r <> town ->> 0 then
    return array[r, null::text];
  end if;
  return array[r, coalesce(town ->> 1, location_key)];
end;
$$;

create function public._local_level(a text[], b text[])
returns int language sql immutable parallel safe
set search_path = pg_catalog as $$
  select case
    when a[1] <> b[1] then 0
    when a[2] = b[2] then 2
    when a[1] = b[1] then 1
    else 0
  end;
$$;

create function public._local_job_tier(origin text[], destination text[],
    home_lat double precision, home_lng double precision,
    job_lat double precision, job_lng double precision)
returns int language plpgsql immutable parallel safe
set search_path = pg_catalog as $$
declare
  distance_km double precision;
  level int;
begin
  -- Reject missing, zero/placeholder and non-finite pins.
  -- The loose Uzbekistan box also bounds the haversine calculation.
  if home_lat between 37 and 46 and job_lat between 37 and 46
     and home_lng between 55.9 and 73.3 and job_lng between 55.9 and 73.3 then
    distance_km := 12742.0176 * asin(sqrt(
      sin(radians(job_lat - home_lat) / 2) ^ 2
      + cos(radians(home_lat)) * cos(radians(job_lat))
        * sin(radians(job_lng - home_lng) / 2) ^ 2
    ));
    if distance_km <= 5 then return 4; end if;
  end if;
  level := public._local_level(origin, destination);
  if level = 2 then return 3; end if;
  if distance_km <= 20 then return 2; end if;
  return level;
end;
$$;

revoke all on function public._local_key(text), public._local_places(),
  public._local_area(jsonb,text,text,text), public._local_level(text[],text[]),
  public._local_job_tier(text[],text[],float8,float8,float8,float8) from public;
grant execute on function public._local_key(text), public._local_places(),
  public._local_area(jsonb,text,text,text), public._local_level(text[],text[]),
  public._local_job_tier(text[],text[],float8,float8,float8,float8) to anon, authenticated, service_role;

-- Keep this SQL invoker function inlineable so PostgREST can push facets
-- and keyword predicates below the sort. No internal limit or offset.
create function public.local_job_feed(
  p_region text, p_district text default null,
  p_lat double precision default null, p_lng double precision default null
) returns setof public.job_search_feed
language sql stable security invoker as $$
  with names as materialized (select public._local_places() as dict),
  origin as materialized (
    select dict, public._local_area(dict, p_region, p_district, null) as area from names
  )
  select f.*
    from public.job_search_feed f cross join origin o
   order by public._local_job_tier(o.area,
              public._local_area(o.dict, f.region, f.district, f.city),
              p_lat, p_lng, f.lat, f.lng) desc,
            f.boost_active desc, f.posted_at desc nulls last, f.id;
$$;
revoke all on function public.local_job_feed(text,text,float8,float8) from public;
grant execute on function public.local_job_feed(text,text,float8,float8) to anon, authenticated, service_role;

-- 0093 résumé eligibility, including dismissals and previous applications.
-- Rank the entire eligible pool before cutting to 30. The broadcast routine
-- still calls recommended_jobs(), so no automatic action changes eligibility.
create function public.local_recommended_jobs(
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

-- Older invitations may only have a notification. Limit the index to these
-- notification types so a shortlist does not scan the full delivery history.
create index notifications_invited_job_idx
  on public.notifications ((data->>'job_id'), recipient_id)
  where type = 'job_match' and data->>'invited' = 'true';

-- Interactive shortlist only. No change to recommended_candidates(),
-- plan eligibility, contact permissions, invite handling or quotas.
create function public.local_candidates(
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
                and j.title ilike '%' || public._escape_ilike(btrim(e.title)) || '%' escape '\'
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
   order by s.score desc, (public.subscriptions_enabled()
             and public.user_has_entitlement(s.id, 'resume_priority')) desc,
            (s.headline_match or s.exp_match) desc, s.location_level desc,
            s.worker_verified desc, s.full_name, s.id
   limit 24;
$$;
revoke all on function public.local_candidates(uuid,text,text) from public, anon;
grant execute on function public.local_candidates(uuid,text,text) to authenticated;

-- Company directory. A business may recruit in several regions. Rank it once
-- by its best open listing and retain companies without any openings. Return
-- only the public directory fields, excluding owner/import/moderation details.
create function public.local_companies(
  p_region text, p_district text default null,
  p_lat double precision default null, p_lng double precision default null
) returns table (
  id uuid, name text, slug text, logo_url text, cover_url text, about text,
  industry text, size text, website text, headquarters text, is_verified boolean
)
language sql stable security invoker as $$
  with names as materialized (select public._local_places() as dict),
  origin as materialized (
    select dict, public._local_area(dict, p_region, p_district, null) as area from names
  ),
  best as (
    select f.company_id, max(public._local_job_tier(o.area,
             public._local_area(o.dict, f.region, f.district, f.city),
             p_lat, p_lng, f.lat, f.lng)) as tier
      from public.job_feed f cross join origin o
     where f.status = 'open'
     group by f.company_id
  )
  select c.id, c.name, c.slug, c.logo_url, c.cover_url, c.about,
         c.industry, c.size, c.website, c.headquarters, c.is_verified
    from public.companies c left join best b on b.company_id = c.id
   where c.blocked_at is null
   order by coalesce(b.tier, 0) desc, c.is_verified desc, c.name, c.id;
$$;
revoke all on function public.local_companies(text,text,float8,float8) from public;
grant execute on function public.local_companies(text,text,float8,float8) to anon, authenticated, service_role;
