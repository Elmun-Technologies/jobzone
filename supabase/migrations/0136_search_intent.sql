-- Occupation names only. Never expand a company name into a job title.
create function public.job_document(title text, company text, category text)
returns text language sql immutable parallel safe set search_path=pg_catalog as $$
 with tokens as (select regexp_split_to_array(public.fold_job_search(coalesce(title,'')), '[^a-z0-9+#]+') as words)
 select concat_ws(' ', public.fold_job_search(concat_ws(' ',title,company,category)),
    (select string_agg(names,' ') from (values
      (public.fold_job_search('haydovchi haydovchisi haydovchilar водитель водители driver')),
      (public.fold_job_search('oshpaz oshpazi повар cook chef')),
      (public.fold_job_search('sotuvchi sotuvchisi продавец salesperson')),
      (public.fold_job_search('kassir кассир cashier')),
      (public.fold_job_search('kuryer kurer курьер courier')),
      (public.fold_job_search('oqituvchi oqituvchisi учитель преподаватель teacher')),
      (public.fold_job_search('hamshira медсестра медбрат nurse')),
      (public.fold_job_search('buxgalter hisobchi бухгалтер accountant')),
      (public.fold_job_search('dasturchi программист developer programmer')),
      (public.fold_job_search('farrosh уборщица уборщик cleaner')),
      (public.fold_job_search('yukchi грузчик loader')),
      (public.fold_job_search('payvandchi сварщик welder')),
      (public.fold_job_search('elektrik электрик electrician')),
      (public.fold_job_search('santexnik сантехник plumber')),
      (public.fold_job_search('tikuvchi швея seamstress tailor')),
      (public.fold_job_search('ofitsiant официант официантка waiter waitress')),
      (public.fold_job_search('sartarosh парикмахер barber hairdresser')),
      (public.fold_job_search('qorovul qoriqchi охранник guard')),
      (public.fold_job_search('dizayner дизайнер designer')),
      (public.fold_job_search('omborchi кладовщик storekeeper')),
      (public.fold_job_search('muhandis инженер engineer')),
      (public.fold_job_search('menejer менеджер manager')),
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
      (public.fold_job_search('operator оператор operator')),
      (public.fold_job_search('nonvoy пекарь baker')),
      (public.fold_job_search('barista бариста')),
      (public.fold_job_search('talaba студент student'))
    ) as terms(names) where words && string_to_array(names,' ')))
 from tokens
$$;
revoke all on function public.job_document(text,text,text) from public;
grant execute on function public.job_document(text,text,text) to anon,authenticated,service_role;
create or replace view public.job_search_feed with (security_invoker=true) as
select f.*, public.job_document(f.title,f.company_name,f.category_name) as search_text
from public.job_feed f where f.status='open';

alter table public.saved_searches add column filters jsonb not null default '{}'
 check (jsonb_typeof(filters)='object' and octet_length(filters::text)<=4096);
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

  if exists(
    select from jsonb_each(new.filters) f
    where case
      when key in ('women','night','disability','formal','verified','salaryShown') then value <> '"1"'
      when key in ('salaryMin','salaryMax','postedWithin') then (value#>>'{}') !~ '^[1-9][0-9]{0,10}$'
      when key='r' then (value#>>'{}') not in ('2','5','10','20','50')
      when key='near' then case when (value#>>'{}') ~ '^[0-9]{1,2}([.][0-9]{1,3})?,[0-9]{1,2}([.][0-9]{1,3})?$'
        then mod(split_part(value#>>'{}',',',1)::numeric,0.005)<>0 or mod(split_part(value#>>'{}',',',2)::numeric,0.005)<>0
        else true end
      when key in ('sort','currency','region','category','view','jobType','workingModel','experienceLevel','schedule')
        then jsonb_typeof(value)<>'string' or char_length(btrim(value#>>'{}')) not between 1 and 120
      when key in ('jobTypes','workingModels','experienceLevels','schedulePatterns','formalizations','driverLicenses','salaryPeriods','titles')
        then case when jsonb_typeof(value)<>'array' then true else jsonb_array_length(value) not between 1 and 40
          or exists(select from jsonb_array_elements(value) a(v) where jsonb_typeof(v)<>'string' or length(btrim(v#>>'{}')) not between 1 and 120) end
      else true end or value='null'::jsonb
  ) then raise exception 'saved_search_invalid_filter' using errcode='22023'; end if;
  if new.keywords is null and new.city is null and
    (new.filters - array['view','sort','currency','near'])='{}'::jsonb then
    raise exception 'saved_search_empty_criteria' using errcode = '22023';
  end if;

  return new;
end;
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
