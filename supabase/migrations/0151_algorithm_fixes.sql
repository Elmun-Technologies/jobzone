-- Fixes to what the product decides by itself. Every function keeps its
-- signature, grants and callers.

-- The fraud filter read an ordinary advert as fraud: a foreign company with a
-- guaranteed salary, a call center script, insurance paid by the employer, "no
-- prepayment". It also missed the plainest form of the fraud, money sent to a
-- card first.
create or replace function public.job_scam_signals(
  p_text     text,
  p_salary   numeric,
  p_currency text,
  p_period   text
) returns text[]
language plpgsql
immutable
set search_path = public
as $$
declare
  t text;
  monthly numeric;
  out text[] := '{}';
begin
  t := translate(
    lower(coalesce(p_text, '')),
    'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯЎҚҒҲ',
    'абвгдеёжзийклмнопрстуфхцчшщъыьэюяўқғҳ'
  );
  t := regexp_replace(t, '[''‘’ʻʼ`´]', '', 'g');
  t := regexp_replace(t, '\s+', ' ', 'g');

  -- Phrases that name a fee or a guarantee in the applicant's favour are
  -- taken out before the text is read: "no prepayment", "an advance is
  -- given", "a guaranteed salary".
  t := regexp_replace(t, '(oldindan tolov|олдиндан тўлов)(siz|сиз|[^ ]* (yoq|йўқ|olinmaydi|олинмайди|soralmaydi|сўралмайди|talab qilinmaydi|талаб қилинмайди|beriladi|берилади|beramiz|берамиз))', ' ', 'g');
  t := regexp_replace(t, '(без|нет|не (нужн|требу|бер)[^ ]*)( [^ ]+)? (предоплат|залог|вступительн[^ ]* взнос)[^ ]*', ' ', 'g');
  t := regexp_replace(t, '(kafolat|garant|кафолат|гарант|guarant)[^ ]*( [^ ]+){0,2} (oylik|maosh|ish haq|daromad|ойлик|маош|иш ҳақ|зарплат|заработн|оклад|доход|оплат|выплат|salary|wage|pay)[^ ]*', ' ', 'g');

  -- `[^ ]*` rather than `\w*`: under the C locale \w does not match Cyrillic.
  -- The phrases are the applicant paying, not the employer paying for
  -- training or uniform, which is a benefit ("оплата обучения").
  if t ~ ('oldindan (tolov|pul)|tolaysiz|tolashingiz (kerak|shart)|garov puli'
      || '|(royxatdan otish|hujjat[^ ]*|rasmiylashtirish) uchun (tolov|pul)'
      || '|олдиндан (тўлов|пул)|тўлайсиз|тўлашингиз (керак|шарт)'
      || '|предоплат|вступительн[^ ]* взнос|взнос[^ ]* за (?!сч)|залог за'
      -- "Send 300 000 to the card first". A salary paid to a card is said in
      -- the passive ("kartaga o'tkaziladi", "переводим на карту").
      || '|(kartaga|karta raqami(ga)?|plastikka|hisob raqami(ga)?)( [^ ]+){0,5} (otkazing|otkazasiz|otkazishingiz|otkazib (bering|qoying)|tolang|pul tashlang)'
      || '|(картага|карта рақами(га)?|пластикка|ҳисоб рақами(га)?)( [^ ]+){0,5} (ўтказинг|ўтказасиз|ўтказишингиз|ўтказиб (беринг|қўйинг)|тўланг)'
      || '|(переведите|перевести нужно|нужно перевести|оплатите|внесите)( [^ ]+){0,4} на (карту|сч[её]т)'
      || '|(нужно|необходимо|надо|требуется) (о|за)?платить|вы оплачиваете|платите за'
      || '|upfront (fee|payment)|registration fee|security deposit'
      || '|you (must|need to|will) pay|fee for (training|documents|visa|uniform|registration)') then
    out := array_append(out, 'upfront_fee');
  end if;

  -- Work abroad, not a foreign company, brand or language.
  if t ~ '(chet el(ga|da)|xorij(ga|da)|чет эл(га|да)|хориж(га|да)|за границ|за рубеж|abroad|overseas)'
     and t ~ ('kafolat|garant|гарант|guarantee|100 ?%'
      || '|tez viza|vizasiz|tilsiz|til bilmasdan|без (знания )?язык|no language') then
    out := array_append(out, 'abroad_guarantee');
  end if;

  -- «скрипт» is what a call center reads from, not crypto.
  if t ~ ('(^|[^a-z])(kripto|crypto)|(^|[^а-я])крипт|bitcoin|биткоин|forex|форекс'
      || '|tarmoq[^ ]* marketing|сетев[^ ]* маркетинг|network marketing|(^|[^a-z])mlm([^a-z]|$)|млм'
      || '|passiv daromad|пассивн[^ ]* доход|passive income') then
    out := array_append(out, 'pyramid_crypto');
  end if;

  -- Handing a passport over for the paperwork is normal; the employer
  -- keeping it is not.
  if t ~ ('(pasport|паспорт|passport)[^ ]*( [^ ]+){0,3} '
      || '(qoldir|olib qoy|ushlab qol|оставл|оставит|забира|hold|keep|surrender)') then
    out := array_append(out, 'passport_hold');
  end if;

  if t ~ ('oson pul|tez pul|ishlamasdan|sarmoyasiz'
      || '|лёгки[^ ]* деньг|легки[^ ]* деньг|быстр[^ ]* заработ|без вложений'
      || '|easy money|no investment|without working') then
    out := array_append(out, 'easy_money');
  end if;

  if p_salary is not null and p_salary > 0 then
    monthly := p_salary * case coalesce(p_period, 'month')
      when 'hour' then 208
      when 'day'  then 26
      when 'year' then 1.0 / 12
      else 1
    end;
    if (upper(coalesce(p_currency, '')) = 'UZS' and monthly > 50000000)
       or (upper(coalesce(p_currency, '')) = 'USD' and monthly > 5000) then
      out := array_append(out, 'salary_outlier');
    end if;
  end if;

  return out;
end;
$$;

-- A saved search for a town missed vacancies that write the town another way.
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

  with dict as materialized (select public._local_places() names),
  active_searches as materialized (
    select
      ss.id,
      ss.name,
      ss.profile_id,
      ss.last_alerted_at,
      ss.daily_pay,ss.filters as f,
      nullif(btrim(coalesce(ss.city, '')), '') as city,
      case when btrim(coalesce(ss.city, '')) <> '' then
        public._local_area(dict.names, null, null, ss.city) end as area,
      public.job_search_patterns(ss.keywords) as patterns
    from public.saved_searches ss
    join _due_searches d on d.id = ss.id
    join public.profiles recipient on recipient.id=ss.profile_id and recipient.suspended_at is null
    cross join dict
  ),
  -- A town is written many ways: "Toshkent", "Tashkent", "Toshkent shahri".
  towns as materialized (
    select t.region, t.city, public._local_area(dict.names, t.region, null, t.city) as area
      from (select distinct j.region, j.city from public.jobs j
             where j.status = 'open' and j.city is not null
               and j.posted_at > (select min(last_alerted_at) from active_searches where city is not null)) t
     cross join dict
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
    left join towns tw on tw.city = j.city and tw.region is not distinct from j.region
    where (ss.city is not null or ss.patterns is not null or ss.f-array['sort','view','currency','near']<>'{}'::jsonb)
      and j.posted_by is distinct from ss.profile_id
      and not exists(select from public.applications a where a.job_id=j.id and a.applicant_id=ss.profile_id)
      and not exists(select from public.notifications n where n.recipient_id=ss.profile_id
        and n.type='job_match' and n.data->>'job_id'=j.id::text and n.data->>'source'='saved_search')
      and not exists (
        select 1 from public.dismissed_jobs d
        where d.profile_id = ss.profile_id and d.job_id = j.id
      )
      and (ss.city is null or j.city = ss.city
           or (tw.area[1] = ss.area[1]
               -- Tashkent is a region of its own: its districts are the city.
               and (tw.area[2] = ss.area[2] or ss.area = array['toshkent', 'tashkent'])))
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

-- A profile filled in on the phone says "Tashkent", a vacancy "Toshkent".
create or replace function public.loc_norm(p text)
returns text
language plpgsql immutable set search_path = pg_catalog as $$
declare
  place text;
begin
  place := nullif(
    btrim(
      regexp_replace(
        translate(lower(btrim(coalesce(p, ''))), '''`ʻʼʹ‘’', ''),
        '\s+(shahri|shahar|sh\.|viloyati|viloyat|tumani|tuman|rayoni|rayon|district|city)$',
        ''
      )
    ),
    ''
  );
  -- The app's town picker writes the English name.
  return case place
    when 'tashkent' then 'toshkent' when 'samarkand' then 'samarqand'
    when 'bukhara' then 'buxoro' when 'andijan' then 'andijon'
    when 'fergana' then 'fargona' else place end;
end $$;

-- Recommendations put any nearby job above the person's own trade.
create or replace function public.local_recommended_jobs(
  p_region text, p_district text default null,
  p_lat double precision default null, p_lng double precision default null
) returns setof public.job_feed
language sql stable security invoker set search_path=pg_catalog as $$
 with names as materialized (select public._local_places() dict),
 me as materialized (
   select p.id,p.desired_positions,p.headline,p.city,p.desired_region,p.desired_district,
          p.desired_pay_min,p.desired_pay_currency,dict,
          public._local_area(dict,p_region,p_district,null) area
     from public.profiles p cross join names where p.id=auth.uid() and p.suspended_at is null
 ),
 roles as materialized (
   select distinct public.fold_job_search(btrim(pos)) term,prior
   from (
     select unnest(array_prepend(m.headline,m.desired_positions)) pos,false prior from me m
     union all
     select e.title,true from public.experiences e join me on e.profile_id=me.id
   ) r where length(btrim(pos))>=3
 ),
 terms as materialized (
   select term,prior,case when term ~ '^[a-z]+$' then public.occupation_aliases(term) else '{}'::text[] end as aliases
   from roles where length(term)>=3
 ),
 skills as materialized (
   select distinct lower(btrim(s.name)) skill from public.profile_skills ps
   join public.skills s on s.id=ps.skill_id join me on ps.profile_id=me.id
 ),
 signals as materialized (
   select j.category_id,sign(sum(e.weight)) as interest
   from (
     select b.job_id,1 weight from public.bookmarks b join me on b.profile_id=me.id where b.created_at>now()-interval '30 days'
     union all
     select a.job_id,2 from public.applications a join me on a.applicant_id=me.id
       where a.applied_at>now()-interval '30 days' and a.current_status<>'withdrawn'
     union all
     select d.job_id,-2 from public.dismissed_jobs d join me on d.profile_id=me.id where d.dismissed_at>now()-interval '30 days'
   ) e join public.job_feed j on j.id=e.job_id
   where j.status='open' and j.salary_period is distinct from 'day' group by j.category_id
 ),
 pool as materialized (
   select f.id,f.region,f.city,f.district,f.lat,f.lng,f.boost_active,f.posted_at,
     f.skills_required,k.title_key,k.title_aliases,coalesce(a.interest,0) interest,
     case when me.desired_pay_min>0 and f.currency=me.desired_pay_currency and f.salary_period='month'
       and f.salary_display='exact' and f.salary_min>=me.desired_pay_min then 1 else 0 end pay_fit
   from public.job_feed f join public.open_discovery_keys k on k.job_id=f.id
   left join signals a on a.category_id=f.category_id cross join me
   where f.status='open' and f.salary_period is distinct from 'day'
    and not exists(select from public.applications x where x.applicant_id=me.id and x.job_id=f.id)
    and not exists(select from public.dismissed_jobs d where d.profile_id=me.id and d.job_id=f.id)
 ),
 -- Jobs in one city share normalization. Compute distances per actual pin.
 places as materialized (
   select p.*,public.location_match_score(p.region,p.district,p.city,me.desired_region,me.desired_district,me.city) loc,
     public._local_area(me.dict,p.region,p.district,p.city) area
   from (select distinct region,district,city from pool) p cross join me
 ),
 scored as materialized (
   select f.id,f.boost_active,f.posted_at,f.pay_fit,f.interest,
     public._local_job_tier(me.area,p.area,p_lat,p_lng,f.lat,f.lng) tier,
     w.wanted or w.done as trade,
     p.loc
     +case when w.wanted then 3 else 0 end
     +case when w.done then 2 else 0 end
     +case when cardinality(f.skills_required)>0 then least(3,(
       select count(*)::int from skills where exists(select from unnest(f.skills_required) req
         where lower(btrim(req))=skill))) else 0 end score
   from pool f join places p on array[f.region,f.district,f.city]=array[p.region,p.district,p.city]
   cross join me
   cross join lateral (
     select exists(select from terms t where not prior and
              (strpos(f.title_key,t.term)>0 or f.title_aliases && t.aliases)) wanted,
            exists(select from terms t where prior and
              (strpos(f.title_key,t.term)>0 or f.title_aliases && t.aliases)) done
   ) w
 ),
 picks as materialized (
   select * from scored where score>0
   -- The person's own trade first, the nearest of it on top.
   order by trade desc,tier desc,score desc,pay_fit desc,interest desc,boost_active desc,posted_at desc nulls last,id limit 30
 )
 select f.* from picks p join public.job_feed f on f.id=p.id
 order by p.trade desc,p.tier desc,p.score desc,p.pay_fit desc,p.interest desc,p.boost_active desc,p.posted_at desc nulls last,p.id;
$$;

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
    select public.title_matches_positions(
             jf.title, me.headline, me.desired_positions) as wanted,
           exists (
             select 1 from public.experiences e
             where e.profile_id = me.uid
               and length(coalesce(btrim(e.title), '')) >= 3
               and jf.title ilike '%' || public._escape_ilike(btrim(e.title)) || '%' escape '\'
           ) as done
  ) w
  cross join lateral (
    select (
        public.location_match_score(
          jf.region, jf.district, jf.city,
          me.desired_region, me.desired_district, me.city
        )
      + (case when w.wanted then 3 else 0 end)
      + (case when w.done then 2 else 0 end)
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
  order by (w.wanted or w.done) desc, sc.score desc, jf.boost_active desc, jf.posted_at desc nulls last
  limit 30;
$$;

-- Of equally good candidates, the first 24 by name were shown and the rest
-- never were.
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
      greatest(p.updated_at, (
        select max(a.applied_at) from public.applications a where a.applicant_id = p.id
      )) as active_at,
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
  -- Equal candidates: whoever was here last, never the alphabet.
  order by score desc, prio desc, worker_verified desc, active_at desc, id
  limit 24;
$$;
