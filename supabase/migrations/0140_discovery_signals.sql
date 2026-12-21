-- Same normalization as 0130. Reuse the expression plan across all titles
-- in a query while preserving the fixed search path and the invoker's rights.
create or replace function public.fold_job_search(raw text)
returns text language plpgsql immutable parallel safe strict
set search_path = pg_catalog
as $$
begin
  return regexp_replace(
    replace(replace(replace(replace(replace(replace(replace(
      translate(
        translate(raw,
          'ABCDEFGHIJKLMNOPQRSTUVWXYZАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯЎҚҒҲ',
          'abcdefghijklmnopqrstuvwxyzабвгдеёжзийклмнопрстуфхцчшщъыьэюяўқғҳ'),
        'абвгдежзийклмнопрстуфхыэўқғҳъь''‘’ʻʼ`´ʹ′＇',
        'abvgdejziyklmnoprstufxieoqgh'),
        'ё','yo'), 'ц','ts'), 'ч','ch'), 'ш','sh'), 'щ','shch'), 'ю','yu'), 'я','ya'),
    '\mye', 'e', 'g');
end $$;

-- Curated keyboard variants and aliases apply to occupation words only.
-- Keep the literal job title intact for compound searches, company and sector.
create function public.occupation_aliases(raw text)
returns text[] language plpgsql immutable strict parallel safe set search_path=pg_catalog as $$
-- Cache the plan for the static dictionary and tokenize the title only once.
declare words text[] := regexp_split_to_array(public.fold_job_search(left(raw,300)), '[^a-z0-9+#]+');
begin
 return (select coalesce(array_agg(names),'{}') from (values
   (public.fold_job_search('haydovchi haydovchisi haydovchilar водитель водители driver haydovci haydovhi xaydovchi хайдовчи водител drvier')),
   (public.fold_job_search('oshpaz oshpazi повар cook chef oshpas oshpoz')),
   (public.fold_job_search('sotuvchi sotuvchisi продавец salesperson sotuvci sotuvi sotuvch')),
   (public.fold_job_search('kassir кассир cashier kasir касир')),
   (public.fold_job_search('kuryer kurer курьер courier kuryir курер deliverman')),
   (public.fold_job_search('oqituvchi oqituvchisi учитель преподаватель teacher oqituvci oqtuvchi преподователь teachr')),
   (public.fold_job_search('hamshira медсестра медбрат nurse xamshira медсестра')),
   (public.fold_job_search('buxgalter hisobchi бухгалтер accountant bugalter buhgalter бухалтер acountant')),
   (public.fold_job_search('dasturchi программист developer programmer dasturci разработчик программист програмер developper')),
   (public.fold_job_search('farrosh уборщица уборщик cleaner farosh')),
   (public.fold_job_search('yukchi грузчик loader')),
   (public.fold_job_search('payvandchi сварщик welder payvandci svarchik сварщик')),
   (public.fold_job_search('elektrik электрик electrician')),
   (public.fold_job_search('santexnik сантехник plumber')),
   (public.fold_job_search('tikuvchi швея seamstress tailor')),
   (public.fold_job_search('ofitsiant официант официантка waiter waitress')),
   (public.fold_job_search('sartarosh парикмахер barber hairdresser')),
   (public.fold_job_search('qorovul qoriqchi охранник guard')),
   (public.fold_job_search('dizayner дизайнер designer')),
   (public.fold_job_search('omborchi кладовщик storekeeper')),
   (public.fold_job_search('muhandis инженер engineer')),
   (public.fold_job_search('menejer менеджер manager menedjer meneger менеджер')),
   (public.fold_job_search('quruvchi строитель builder')),
   (public.fold_job_search('shifokor врач doctor')),
   (public.fold_job_search('mexanik механик mechanic')),
   (public.fold_job_search('administrator администратор administrator')),
   (public.fold_job_search('sotuv savdo продажи sales')),
   (public.fold_job_search('tarjimon переводчик translator')),
   (public.fold_job_search('yurist юрист lawyer')),
   (public.fold_job_search('marketolog маркетолог marketer')),
   (public.fold_job_search('yordamchi помощник assistant')),
   (public.fold_job_search('usta мастер technician')),
   (public.fold_job_search('operator оператор operator operatr')),
   (public.fold_job_search('nonvoy пекарь baker')),
   (public.fold_job_search('barista бариста')),
   (public.fold_job_search('talaba студент student'))
 ) as terms(names) where words && string_to_array(names,' '));
end $$;
revoke all on function public.occupation_aliases(text) from public;
grant execute on function public.occupation_aliases(text) to anon,authenticated,service_role;

create or replace function public.job_document(title text, company text, category text)
returns text language plpgsql immutable parallel safe set search_path=pg_catalog as $$
begin
 return concat_ws(' ',public.fold_job_search(concat_ws(' ',title,company,category)),
                  array_to_string(public.occupation_aliases(title),' '));
end $$;

-- A single recognized occupational title can cross languages. A multiword
-- requirement must still match as a whole. Treat %, _ and backslashes literally.
create or replace function public.title_matches_positions(
 p_title text,p_headline text,p_positions text[])
returns boolean language plpgsql immutable set search_path=pg_catalog as $$
declare
  title_key text;
  title_aliases text[];
  pos text;
  term text;
begin
  if p_title is null then return false; end if;
  foreach pos in array array_prepend(p_headline,p_positions) loop
    if pos is null or length(btrim(pos))<3 then continue; end if;
    term := public.fold_job_search(btrim(pos));
    title_key := coalesce(title_key,public.fold_job_search(p_title));
    if length(term)>=3 and strpos(title_key,term)>0 then return true; end if;
    if term ~ '^[a-z]+$' then
      title_aliases := coalesce(title_aliases,public.occupation_aliases(p_title));
      if title_aliases && public.occupation_aliases(pos) then return true; end if;
    end if;
  end loop;
  return false;
end $$;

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

-- Preserve the existing normalization rules with cached expression plans.
create or replace function public.loc_norm(p text)
returns text
language plpgsql immutable set search_path = pg_catalog as $$
begin
  return nullif(
    btrim(
      regexp_replace(
        translate(lower(btrim(coalesce(p, ''))), '''`ʻʼʹ‘’', ''),
        '\s+(shahri|shahar|sh\.|viloyati|viloyat|tumani|tuman|rayoni|rayon|district|city)$',
        ''
      )
    ),
    ''
  );
end $$;

create or replace function public.location_match_score(
  p_job_region text, p_job_district text, p_job_city text,
  p_region text, p_district text, p_city text
) returns int language plpgsql immutable set search_path=pg_catalog as $$
declare
  job_city text := public.loc_norm(p_job_city);
  job_district text := public.loc_norm(p_job_district);
begin
  if public.loc_norm(p_district) in (job_district,job_city)
     or public.loc_norm(p_city) in (job_city,job_district) then return 3; end if;
  if public.loc_norm(p_region) in (public.loc_norm(p_job_region),job_city) then return 2; end if;
  return 0;
end $$;

create or replace function public.local_recommended_jobs(
  p_region text, p_district text default null,
  p_lat double precision default null, p_lng double precision default null
) returns setof public.job_feed
language sql stable security invoker set search_path = pg_catalog as $$
  with names as materialized (select public._local_places() as dict),
  me as materialized (
    select p.id, p.city, p.headline, p.desired_pay_min as salary_expectation, p.desired_pay_currency as currency, p.desired_positions, p.desired_region, p.desired_district,
           dict, public._local_area(dict, p_region, p_district, null) as area
      from public.profiles p cross join names
     where p.id = auth.uid() and p.suspended_at is null
  ),
  -- Rank narrow rows once. Fetch the full (RLS and contact-restricted)
  -- feed only for the winners, without retaining job descriptions in a sort.
  scored as materialized (
    select f.id, f.boost_active, f.posted_at,
           f.region, f.district, f.city, f.lat, f.lng,
           case when me.salary_expectation>0 and f.currency=me.currency
                  and f.salary_period='month' and f.salary_display='exact'
                  and f.salary_min>=me.salary_expectation then 1 else 0 end as pay_fit,
           (public.location_match_score(f.region, f.district, f.city,
          me.desired_region, me.desired_district, me.city)
        + (case when public.title_matches_positions(f.title, me.headline, me.desired_positions)
                then 3 else 0 end)
        + (case when exists (
            select 1 from public.experiences e
             where e.profile_id = me.id and length(btrim(e.title)) >= 3
               and public.title_matches_positions(f.title,e.title,null)
          ) then 2 else 0 end)
        + least((
            select count(*) from public.profile_skills ps
              join public.skills s on s.id = ps.skill_id
             where ps.profile_id = me.id
               and exists (select from unnest(f.skills_required) req
                            where lower(btrim(req)) = lower(btrim(s.name)))
          )::int, 3)
           ) as score
    from public.job_feed f cross join me
   where f.status = 'open' and f.salary_period is distinct from 'day'
     and not exists (select from public.applications a
                      where a.job_id = f.id and a.applicant_id = me.id)
     and not exists (select from public.dismissed_jobs d
                      where d.job_id = f.id and d.profile_id = me.id)
  ),
  picks as materialized (
    select s.id, s.score, s.pay_fit, s.boost_active, s.posted_at,
           public._local_job_tier(me.area,
              public._local_area(me.dict, s.region, s.district, s.city),
              p_lat, p_lng, s.lat, s.lng) as tier
      from scored s cross join me where s.score > 0
     order by tier desc, score desc, pay_fit desc, boost_active desc, posted_at desc nulls last, s.id
     limit 30
  )
  select f.* from picks p join public.job_feed f on f.id=p.id
   order by p.tier desc, p.score desc, p.pay_fit desc, p.boost_active desc, p.posted_at desc nulls last, p.id;
$$;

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
    where (ss.city is not null or ss.patterns is not null or ss.f-array['sort','view','currency','near']<>'{}'::jsonb)
      and j.posted_by is distinct from ss.profile_id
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
           public.job_document(j.title,c.name,cat.name) like all (ss.patterns))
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
