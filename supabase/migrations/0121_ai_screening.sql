-- ---------------------------------------------------------------------------
-- 0121_ai_screening.sql
-- AI screening: the agent that sorts a vacancy's applicants for the employer.
--
-- A vacancy whose owner turns screening on (`set_job_screening`) gives every
-- new applicant a session (`screening_sessions`, made by a trigger on
-- `applications`). The candidate consents and takes a short skill test drawn
-- from a bank (`screening_test_items`, graded here, no AI), then a structured
-- interview that the agent runs (edge function, a later migration's caller):
-- it records the turns (`screening_record_turn`) and hands in one 1–5 score per
-- competency with evidence (`screening_complete`). The overall score and the
-- recommendation are computed here, not by the model: 70 % interview, 30 % test;
-- strong ≥ 75, consider ≥ 55, else weak.
--
-- The agent only recommends. Nothing here rejects, shortlists or hires: the
-- employer reads the ranked results (`job_screening_results`) and decides.
-- The candidate sees their own test and transcript, never the scores.
--
-- Tracks (`screening_tracks`) say what is measured for a kind of job: the
-- competencies with their rubric, the interview guide (uz/ru) and the test
-- size. Two are seeded: sales floor / cashier and call centre.
--
-- Cost control: every AI interview counts against the employer's month
-- (`ai_screening`, a plan limit; while subscriptions are off, the pilot limit
-- in platform_settings['ai_screening']) and, past it, against packs bought
-- from the Hamyon (`buy_screening_pack`). With neither left the candidate still
-- takes the test and the employer gets that score (flag `no_interview_quota`).
-- The test costs nothing and never counts.
--
-- All of it is off until platform_settings['ai_screening'].enabled is true.
-- No client reads or writes these tables directly; every path is an RPC.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. The switch
-- ---------------------------------------------------------------------------
insert into public.platform_settings (key, value)
values ('ai_screening', jsonb_build_object(
  'enabled', false,
  -- AI interviews per employer a month while subscriptions are switched off.
  'pilot_monthly', 20,
  -- Pack size → price in so'm, bought from the Hamyon.
  'packs', jsonb_build_object('10', 50000, '50', 200000)))
on conflict (key) do nothing;

create or replace function public.ai_screening_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select s.value -> 'enabled' = 'true'::jsonb
       from public.platform_settings s
      where s.key = 'ai_screening'),
    false);
$$;

revoke all on function public.ai_screening_enabled() from public;
grant execute on function public.ai_screening_enabled() to anon, authenticated, service_role;

create or replace function public._ai_screening_setting(p_key text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select s.value -> p_key from public.platform_settings s where s.key = 'ai_screening';
$$;

revoke all on function public._ai_screening_setting(text) from public, anon, authenticated;

-- The plan feature: AI interviews a month. Not part of the free and Start
-- plans (0 = not included); packs still work for them.
update public.subscription_plans
   set entitlements = entitlements || jsonb_build_object(
         'ai_screening',
         case code when 'employer_business' then 20 when 'employer_pro' then 60 else 0 end),
       updated_at = now()
 where audience = 'employer'
   and not (entitlements ? 'ai_screening');

-- ---------------------------------------------------------------------------
-- 2. Tracks and the test bank
-- ---------------------------------------------------------------------------
create table if not exists public.screening_tracks (
  code                text primary key check (code ~ '^[a-z][a-z_]{1,39}$'),
  -- Trades the track is offered for first (job_categories.slug).
  category_slugs      text[] not null default '{}',
  name                jsonb not null,  -- {"uz","ru","en"}
  -- [{key, weight, name:{uz,ru,en}, rubric:{"1","3","5"}}]; the rubric is
  -- what the agent scores against and stays server side.
  competencies        jsonb not null check (jsonb_typeof(competencies) = 'array'),
  -- {"uz":[{competency, question}], "ru":[...]}: what the agent asks first for
  -- each competency; it may follow up.
  interview_guide     jsonb not null check (jsonb_typeof(interview_guide) = 'object'),
  test_size           int not null default 8 check (test_size between 4 and 30),
  test_minutes        int not null default 12 check (test_minutes between 3 and 60),
  is_active           boolean not null default true,
  updated_at          timestamptz not null default now()
);

alter table public.screening_tracks enable row level security;
revoke all on public.screening_tracks from anon, authenticated;

create table if not exists public.screening_test_items (
  id          uuid primary key default gen_random_uuid(),
  track_code  text not null references public.screening_tracks(code) on delete cascade,
  lang        text not null check (lang in ('uz', 'ru')),
  competency  text not null,
  prompt      text not null check (char_length(prompt) between 5 and 600),
  options     jsonb not null check (
                jsonb_typeof(options) = 'array'
                and jsonb_array_length(options) between 2 and 5),
  correct     int not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  check (correct >= 0 and correct < jsonb_array_length(options))
);
create index if not exists screening_test_items_track_idx
  on public.screening_test_items (track_code, lang) where is_active;

alter table public.screening_test_items enable row level security;
revoke all on public.screening_test_items from anon, authenticated;

-- What a client may know of the tracks: names and competencies, no rubric,
-- no interview guide.
create or replace function public.screening_tracks_public()
returns table (code text, category_slugs text[], name jsonb, competencies jsonb,
               test_size int, test_minutes int)
language sql
stable
security definer
set search_path = public
as $$
  select t.code, t.category_slugs, t.name,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'key', c -> 'key', 'name', c -> 'name', 'weight', c -> 'weight')
                  order by ord)
             from jsonb_array_elements(t.competencies) with ordinality as e(c, ord)
         ), '[]'::jsonb),
         t.test_size, t.test_minutes
    from public.screening_tracks t
   where t.is_active
   order by t.code;
$$;

revoke all on function public.screening_tracks_public() from public;
grant execute on function public.screening_tracks_public() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Per vacancy
-- ---------------------------------------------------------------------------
create table if not exists public.job_screening (
  job_id          uuid primary key references public.jobs(id) on delete cascade,
  track_code      text not null references public.screening_tracks(code),
  enabled         boolean not null default true,
  -- How many of the best the results mark as the recommended shortlist.
  shortlist_size  int not null default 5 check (shortlist_size between 1 and 50),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table public.job_screening enable row level security;
revoke all on public.job_screening from anon, authenticated;

-- The owner of a job: its company's owner.
create or replace function public._job_owner(p_job uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select c.owner_id
    from public.jobs j
    join public.companies c on c.id = j.company_id
   where j.id = p_job;
$$;

revoke all on function public._job_owner(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Sessions
-- ---------------------------------------------------------------------------
create table if not exists public.screening_sessions (
  id                    uuid primary key default gen_random_uuid(),
  application_id        uuid not null unique references public.applications(id) on delete cascade,
  job_id                uuid not null references public.jobs(id) on delete cascade,
  seeker_id             uuid not null references public.profiles(id) on delete cascade,
  track_code            text not null references public.screening_tracks(code),
  lang                  text not null default 'uz' check (lang in ('uz', 'ru')),
  status                text not null default 'invited' check (status in (
                          'invited',    -- waiting for the candidate's consent
                          'testing',    -- the test is running
                          'interview',  -- the agent is interviewing
                          'scoring',    -- the interview is over, the agent scores it
                          'completed',  -- results are ready for the employer
                          'declined',   -- the candidate said no
                          'expired')),  -- nobody finished in time
  -- The test as served: [{id, competency, prompt, options}] (no answers).
  test_items            jsonb not null default '[]',
  test_key              int[] not null default '{}',
  test_answers          int[],
  test_started_at       timestamptz,
  test_deadline         timestamptz,
  test_score            int check (test_score between 0 and 100),
  -- [{role: "agent" | "candidate", text, at}]
  transcript            jsonb not null default '[]',
  interview_started_at  timestamptz,
  -- {competency: {score: 1..5, evidence: text}}
  scores                jsonb,
  interview_score       int check (interview_score between 0 and 100),
  overall               int check (overall between 0 and 100),
  recommendation        text check (recommendation in ('strong', 'consider', 'weak')),
  summary               text,
  flags                 text[] not null default '{}',
  consented_at          timestamptz,
  completed_at          timestamptz,
  expires_at            timestamptz not null default now() + interval '72 hours',
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists screening_sessions_job_idx on public.screening_sessions (job_id, status);
create index if not exists screening_sessions_seeker_idx on public.screening_sessions (seeker_id);
create index if not exists screening_sessions_open_idx
  on public.screening_sessions (status, expires_at)
  where status in ('invited', 'testing', 'interview', 'scoring');

alter table public.screening_sessions enable row level security;
revoke all on public.screening_sessions from anon, authenticated;

-- A new application on a screened vacancy gets its session. Screening must
-- never stand in the way of applying, so a failure here only warns.
create or replace function public.trg_application_screening()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_track text;
begin
  if not public.ai_screening_enabled() then
    return new;
  end if;
  select js.track_code into v_track
    from public.job_screening js
    join public.screening_tracks t on t.code = js.track_code and t.is_active
   where js.job_id = new.job_id
     and js.enabled;
  if v_track is null then
    return new;
  end if;
  begin
    insert into public.screening_sessions (application_id, job_id, seeker_id, track_code)
    values (new.id, new.job_id, new.applicant_id, v_track)
    on conflict (application_id) do nothing;
  exception when others then
    raise warning 'screening session not created for application %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function public.trg_application_screening() from public, anon, authenticated;

drop trigger if exists trg_application_screening on public.applications;
create trigger trg_application_screening
  after insert on public.applications
  for each row execute function public.trg_application_screening();

-- ---------------------------------------------------------------------------
-- 5. Quota: the month's AI interviews, then packs
-- ---------------------------------------------------------------------------
create table if not exists public.screening_usage_log (
  session_id  uuid primary key references public.screening_sessions(id) on delete cascade,
  employer_id uuid not null references public.profiles(id) on delete cascade,
  company_id  uuid not null references public.companies(id) on delete cascade,
  source      text not null check (source in ('plan', 'pack')),
  created_at  timestamptz not null default now()
);
create index if not exists screening_usage_log_employer_idx
  on public.screening_usage_log (employer_id, created_at);
create index if not exists screening_usage_log_company_idx
  on public.screening_usage_log (company_id, source);

alter table public.screening_usage_log enable row level security;
revoke all on public.screening_usage_log from anon, authenticated;

create table if not exists public.screening_pack_orders (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  buyer_id    uuid not null references public.profiles(id) on delete cascade,
  size        int not null check (size > 0),
  amount_uzs  numeric not null check (amount_uzs > 0),
  created_at  timestamptz not null default now()
);
create index if not exists screening_pack_orders_company_idx
  on public.screening_pack_orders (company_id);

alter table public.screening_pack_orders enable row level security;
revoke all on public.screening_pack_orders from anon, authenticated;

-- The month's limit of AI interviews: null = no limit.
create or replace function public._screening_monthly_limit(p_employer uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.subscriptions_enabled()
      then public.user_entitlement_limit(p_employer, 'ai_screening')
    else greatest(coalesce((public._ai_screening_setting('pilot_monthly'))::text::int, 0), 0)
  end;
$$;

revoke all on function public._screening_monthly_limit(uuid) from public, anon, authenticated;

create or replace function public._screening_pack_balance(p_company uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select (coalesce((select sum(o.size) from public.screening_pack_orders o
                     where o.company_id = p_company), 0)
        - (select count(*) from public.screening_usage_log l
            where l.company_id = p_company and l.source = 'pack'))::int;
$$;

revoke all on function public._screening_pack_balance(uuid) from public, anon, authenticated;

-- Takes one AI interview for a session: from the month first, then a pack.
-- Returns false when neither is left. A session counts once.
create or replace function public._screening_consume(p_session uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job      uuid;
  v_company  uuid;
  v_employer uuid;
  v_limit    int;
  v_used     int;
begin
  if exists (select 1 from public.screening_usage_log l where l.session_id = p_session) then
    return true;
  end if;
  select s.job_id into v_job from public.screening_sessions s where s.id = p_session;
  select j.company_id, c.owner_id into v_company, v_employer
    from public.jobs j join public.companies c on c.id = j.company_id
   where j.id = v_job;
  if v_employer is null then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_screening:' || v_company::text, 0));

  v_limit := public._screening_monthly_limit(v_employer);
  select count(*) into v_used
    from public.screening_usage_log l
   where l.employer_id = v_employer
     and l.source = 'plan'
     and l.created_at >= public._plan_month_start();
  if v_limit is null or v_used < v_limit then
    insert into public.screening_usage_log (session_id, employer_id, company_id, source)
    values (p_session, v_employer, v_company, 'plan');
    return true;
  end if;
  if public._screening_pack_balance(v_company) > 0 then
    insert into public.screening_usage_log (session_id, employer_id, company_id, source)
    values (p_session, v_employer, v_company, 'pack');
    return true;
  end if;
  return false;
end;
$$;

revoke all on function public._screening_consume(uuid) from public, anon, authenticated;

-- The employer's own numbers, for the vacancy toggle and the plan page.
create or replace function public.my_screening_quota()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_company uuid;
  v_limit   int;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  select c.id into v_company from public.companies c
   where c.owner_id = v_uid order by c.created_at limit 1;
  v_limit := public._screening_monthly_limit(v_uid);
  return jsonb_build_object(
    'enabled', public.ai_screening_enabled(),
    'monthly_limit', v_limit,
    'used', (select count(*) from public.screening_usage_log l
              where l.employer_id = v_uid and l.source = 'plan'
                and l.created_at >= public._plan_month_start()),
    'pack_balance', case when v_company is null then 0
                         else public._screening_pack_balance(v_company) end,
    'packs', coalesce(public._ai_screening_setting('packs'), '{}'::jsonb));
end;
$$;

revoke all on function public.my_screening_quota() from public, anon;
grant execute on function public.my_screening_quota() to authenticated;

-- A pack of AI interviews from the Hamyon. Sizes and prices are the admin's
-- (platform_settings['ai_screening'].packs); a pack does not expire.
create or replace function public.buy_screening_pack(p_size int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid        uuid := auth.uid();
  v_company    uuid;
  v_blocked_at timestamptz;
  v_price      numeric;
  v_balance    numeric;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.ai_screening_enabled() then
    raise exception 'ai_screening_disabled';
  end if;
  v_price := (public._ai_screening_setting('packs') ->> p_size::text)::numeric;
  if v_price is null or v_price <= 0 then
    raise exception 'unknown_pack';
  end if;

  select c.id, c.blocked_at into v_company, v_blocked_at
    from public.companies c
   where c.owner_id = v_uid
   order by c.created_at
   limit 1;
  if v_company is null then
    raise exception 'not_owner';
  end if;
  if v_blocked_at is not null then
    raise exception 'company_blocked';
  end if;

  -- The same lock every Hamyon spend takes, so two tabs cannot overdraw.
  perform pg_advisory_xact_lock(hashtext(v_company::text));

  select coalesce(sum(t.amount_uzs), 0) into v_balance
    from public.wallet_transactions t
   where t.company_id = v_company
     and t.status = 'completed';
  if v_balance - v_price < 0 then
    raise exception 'insufficient_funds';
  end if;

  insert into public.wallet_transactions
    (company_id, kind, amount_uzs, status, description, created_by, completed_at)
  values
    (v_company, 'spend', -v_price, 'completed',
     'AI saralash: ' || p_size || ' ta nomzod', v_uid, now());

  insert into public.screening_pack_orders (company_id, buyer_id, size, amount_uzs)
  values (v_company, v_uid, p_size, v_price);

  return public._screening_pack_balance(v_company);
end;
$$;

revoke all on function public.buy_screening_pack(int) from public, anon;
grant execute on function public.buy_screening_pack(int) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. The employer: turning it on, reading the results
-- ---------------------------------------------------------------------------
create or replace function public.set_job_screening(
  p_job            uuid,
  p_track          text,
  p_enabled        boolean default true,
  p_shortlist_size int default 5
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if public._job_owner(p_job) is distinct from v_uid then
    raise exception 'not authorized';
  end if;
  if p_enabled and not public.ai_screening_enabled() then
    raise exception 'ai_screening_disabled';
  end if;
  if not exists (select 1 from public.screening_tracks t
                  where t.code = p_track and t.is_active) then
    raise exception 'unknown_track';
  end if;
  -- Turning it on needs some way to pay for interviews: the plan's month or a
  -- pack. (The test alone is free, but a screening that can never interview
  -- would only disappoint.)
  if p_enabled
     and coalesce(public._screening_monthly_limit(v_uid), 1) = 0
     and public._screening_pack_balance(
           (select j.company_id from public.jobs j where j.id = p_job)) <= 0 then
    raise exception using errcode = 'P0001', message = 'entitlement_required',
      hint = 'ai_screening';
  end if;

  insert into public.job_screening (job_id, track_code, enabled, shortlist_size)
  values (p_job, p_track, p_enabled, coalesce(p_shortlist_size, 5))
  on conflict (job_id) do update
     set track_code     = excluded.track_code,
         enabled        = excluded.enabled,
         shortlist_size = excluded.shortlist_size,
         updated_at     = now();
end;
$$;

revoke all on function public.set_job_screening(uuid, text, boolean, int) from public, anon;
grant execute on function public.set_job_screening(uuid, text, boolean, int) to authenticated;

create or replace function public.job_screening_config(p_job uuid)
returns table (track_code text, enabled boolean, shortlist_size int)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public._job_owner(p_job) is distinct from auth.uid() then
    raise exception 'not authorized';
  end if;
  return query
    select js.track_code, js.enabled, js.shortlist_size
      from public.job_screening js
     where js.job_id = p_job;
end;
$$;

revoke all on function public.job_screening_config(uuid) from public, anon;
grant execute on function public.job_screening_config(uuid) to authenticated;

-- Ranked results of one vacancy, best first. `shortlisted` marks the top
-- `shortlist_size` that are not weak: a recommendation, never a decision.
create or replace function public.job_screening_results(p_job uuid)
returns table (
  application_id  uuid,
  applicant_id    uuid,
  full_name       text,
  status          text,
  test_score      int,
  interview_score int,
  overall         int,
  recommendation  text,
  summary         text,
  scores          jsonb,
  flags           text[],
  completed_at    timestamptz,
  rank            int,
  shortlisted     boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_size int;
begin
  if public._job_owner(p_job) is distinct from auth.uid() then
    raise exception 'not authorized';
  end if;
  select js.shortlist_size into v_size from public.job_screening js where js.job_id = p_job;
  return query
    with ranked as (
      select s.*,
             case when s.status = 'completed' then
               row_number() over (
                 partition by (s.status = 'completed')
                 order by s.overall desc nulls last, s.completed_at)
             end as rk
        from public.screening_sessions s
       where s.job_id = p_job
    )
    select r.application_id, r.seeker_id, p.full_name, r.status, r.test_score,
           r.interview_score, r.overall, r.recommendation, r.summary, r.scores,
           r.flags, r.completed_at, r.rk::int,
           coalesce(r.rk <= coalesce(v_size, 5) and r.recommendation <> 'weak', false)
      from ranked r
      join public.profiles p on p.id = r.seeker_id
     order by r.rk nulls last, r.created_at;
end;
$$;

revoke all on function public.job_screening_results(uuid) from public, anon;
grant execute on function public.job_screening_results(uuid) to authenticated;

-- One candidate's evidence for the owner: the test with the right answers and
-- the interview as it went.
create or replace function public.screening_detail(p_application uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.screening_sessions;
begin
  select * into s from public.screening_sessions x where x.application_id = p_application;
  if s.id is null or public._job_owner(s.job_id) is distinct from auth.uid() then
    raise exception 'not authorized';
  end if;
  return jsonb_build_object(
    'status', s.status,
    'lang', s.lang,
    'test', (select coalesce(jsonb_agg(jsonb_build_object(
                       'prompt', i -> 'prompt',
                       'options', i -> 'options',
                       'competency', i -> 'competency',
                       'correct', s.test_key[ord],
                       'answer', s.test_answers[ord]) order by ord), '[]'::jsonb)
               from jsonb_array_elements(s.test_items) with ordinality as e(i, ord)),
    'test_score', s.test_score,
    'transcript', s.transcript,
    'scores', s.scores,
    'interview_score', s.interview_score,
    'overall', s.overall,
    'recommendation', s.recommendation,
    'summary', s.summary,
    'flags', to_jsonb(s.flags));
end;
$$;

revoke all on function public.screening_detail(uuid) from public, anon;
grant execute on function public.screening_detail(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. The candidate: consent, the test, their own view
-- ---------------------------------------------------------------------------
create or replace function public._my_session(p_application uuid)
returns public.screening_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.screening_sessions;
begin
  select * into s from public.screening_sessions x
   where x.application_id = p_application
   for update;
  if s.id is null or s.seeker_id is distinct from auth.uid() then
    raise exception 'not authorized';
  end if;
  return s;
end;
$$;

revoke all on function public._my_session(uuid) from public, anon, authenticated;

-- What the candidate sees: where they are, the test while it runs (without
-- the answers) and the interview so far. Never a score.
create or replace function public.my_screening(p_application uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.screening_sessions;
begin
  select * into s from public.screening_sessions x where x.application_id = p_application;
  if s.id is null or s.seeker_id is distinct from auth.uid() then
    raise exception 'not authorized';
  end if;
  return jsonb_build_object(
    'status', s.status,
    'lang', s.lang,
    'track', s.track_code,
    'job_id', s.job_id,
    'expires_at', s.expires_at,
    'test_minutes', (select t.test_minutes from public.screening_tracks t where t.code = s.track_code),
    'test_size', (select t.test_size from public.screening_tracks t where t.code = s.track_code),
    'test', case when s.status = 'testing' then
              jsonb_build_object(
                'deadline', s.test_deadline,
                'items', (select coalesce(jsonb_agg(jsonb_build_object(
                                  'prompt', i -> 'prompt', 'options', i -> 'options')
                                  order by ord), '[]'::jsonb)
                            from jsonb_array_elements(s.test_items) with ordinality as e(i, ord)))
            end,
    'transcript', s.transcript);
end;
$$;

revoke all on function public.my_screening(uuid) from public, anon;
grant execute on function public.my_screening(uuid) to authenticated;

-- Consent, and the test starts: a fresh draw from the bank in the chosen
-- language (Uzbek items fill in when a language has too few).
create or replace function public.screening_start(p_application uuid, p_lang text default 'uz')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s       public.screening_sessions := public._my_session(p_application);
  v_lang  text := case when p_lang = 'ru' then 'ru' else 'uz' end;
  v_track public.screening_tracks;
  v_items jsonb;
  v_key   int[];
begin
  if s.status <> 'invited' then
    raise exception 'screening_not_open';
  end if;
  if s.expires_at < now() then
    update public.screening_sessions set status = 'expired', updated_at = now() where id = s.id;
    raise exception 'screening_expired';
  end if;
  select * into v_track from public.screening_tracks t where t.code = s.track_code;

  with drawn as (
    select i.*
      from public.screening_test_items i
     where i.track_code = s.track_code
       and i.is_active
       and i.lang in (v_lang, 'uz')
     order by (i.lang = v_lang) desc, random()
     limit v_track.test_size
  ), shuffled as (
    select d.*, row_number() over (order by random()) as ord from drawn d
  )
  select jsonb_agg(jsonb_build_object('id', x.id, 'competency', x.competency,
                                      'prompt', x.prompt, 'options', x.options)
                   order by x.ord),
         array_agg(x.correct order by x.ord)
    into v_items, v_key
    from shuffled x;

  if v_items is null then
    raise exception 'no_test_items';
  end if;

  update public.screening_sessions
     set status          = 'testing',
         lang            = v_lang,
         consented_at    = now(),
         test_items      = v_items,
         test_key        = v_key,
         test_started_at = now(),
         test_deadline   = now() + make_interval(mins => v_track.test_minutes),
         updated_at      = now()
   where id = s.id;

  return public.my_screening(p_application);
end;
$$;

revoke all on function public.screening_start(uuid, text) from public, anon;
grant execute on function public.screening_start(uuid, text) to authenticated;

create or replace function public.screening_decline(p_application uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.screening_sessions := public._my_session(p_application);
begin
  if s.status not in ('invited', 'testing') then
    raise exception 'screening_not_open';
  end if;
  update public.screening_sessions
     set status = 'declined', updated_at = now()
   where id = s.id;
end;
$$;

revoke all on function public.screening_decline(uuid) from public, anon;
grant execute on function public.screening_decline(uuid) to authenticated;

-- The overall score and the recommendation, from the two parts. A part that
-- did not happen does not count against the candidate.
create or replace function public._screening_overall(p_test int, p_interview int)
returns int
language sql
immutable
as $$
  select case
    when p_interview is null and p_test is null then null
    when p_interview is null then p_test
    when p_test is null then p_interview
    else round(0.7 * p_interview + 0.3 * p_test)::int
  end;
$$;

create or replace function public._screening_recommendation(p_overall int)
returns text
language sql
immutable
as $$
  select case
    when p_overall is null then null
    when p_overall >= 75 then 'strong'
    when p_overall >= 55 then 'consider'
    else 'weak'
  end;
$$;

-- The answers, graded here. Then the interview, if the employer has an AI
-- interview left; otherwise the test alone is the result.
create or replace function public.screening_submit_test(p_application uuid, p_answers int[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s       public.screening_sessions := public._my_session(p_application);
  v_n     int;
  v_right int := 0;
  v_score int;
begin
  if s.status <> 'testing' then
    raise exception 'screening_not_open';
  end if;
  -- A minute of grace for the network; after that the test is over.
  if now() > s.test_deadline + interval '1 minute' then
    raise exception 'test_time_over';
  end if;
  v_n := coalesce(array_length(s.test_key, 1), 0);
  if coalesce(array_length(p_answers, 1), 0) <> v_n then
    raise exception 'answers_mismatch';
  end if;
  for i in 1 .. v_n loop
    if p_answers[i] is not distinct from s.test_key[i] then
      v_right := v_right + 1;
    end if;
  end loop;
  v_score := case when v_n = 0 then 0 else round(100.0 * v_right / v_n)::int end;

  update public.screening_sessions
     set test_answers = p_answers,
         test_score   = v_score,
         updated_at   = now()
   where id = s.id;

  if public._screening_consume(s.id) then
    update public.screening_sessions
       set status = 'interview',
           -- The interview gets its own day from here.
           expires_at = greatest(expires_at, now() + interval '24 hours'),
           updated_at = now()
     where id = s.id;
  else
    update public.screening_sessions
       set status         = 'completed',
           flags          = array_append(flags, 'no_interview_quota'),
           overall        = public._screening_overall(v_score, null),
           recommendation = public._screening_recommendation(public._screening_overall(v_score, null)),
           completed_at   = now(),
           updated_at     = now()
     where id = s.id;
  end if;

  return public.my_screening(p_application);
end;
$$;

revoke all on function public.screening_submit_test(uuid, int[]) from public, anon;
grant execute on function public.screening_submit_test(uuid, int[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. The agent (service role only)
-- ---------------------------------------------------------------------------
-- What the agent needs to run the interview: the session, the track's
-- rubric and guide in the session's language.
create or replace function public.screening_agent_context(p_session uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'session_id', s.id,
    'application_id', s.application_id,
    'seeker_id', s.seeker_id,
    'status', s.status,
    'lang', s.lang,
    'job', jsonb_build_object('id', j.id, 'title', j.title, 'description', j.description),
    'track', jsonb_build_object(
      'code', t.code,
      'competencies', t.competencies,
      'guide', coalesce(t.interview_guide -> s.lang, t.interview_guide -> 'uz')),
    'test_score', s.test_score,
    'transcript', s.transcript)
    from public.screening_sessions s
    join public.screening_tracks t on t.code = s.track_code
    join public.jobs j on j.id = s.job_id
   where s.id = p_session;
$$;

revoke all on function public.screening_agent_context(uuid) from public, anon, authenticated;
grant execute on function public.screening_agent_context(uuid) to service_role;

-- One turn of the interview. The transcript is capped: a runaway exchange
-- stops recording rather than growing without bound.
create or replace function public.screening_record_turn(p_session uuid, p_role text, p_text text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_len int;
begin
  if p_role not in ('agent', 'candidate') then
    raise exception 'bad_role';
  end if;
  select jsonb_array_length(transcript) into v_len
    from public.screening_sessions
   where id = p_session and status = 'interview'
   for update;
  if v_len is null then
    raise exception 'screening_not_open';
  end if;
  if v_len >= 60 then
    raise exception 'transcript_full';
  end if;
  update public.screening_sessions
     set transcript = transcript || jsonb_build_array(jsonb_build_object(
                        'role', p_role,
                        'text', left(coalesce(p_text, ''), 2000),
                        'at', now())),
         interview_started_at = coalesce(interview_started_at, now()),
         updated_at = now()
   where id = p_session;
  return v_len + 1;
end;
$$;

revoke all on function public.screening_record_turn(uuid, text, text) from public, anon, authenticated;
grant execute on function public.screening_record_turn(uuid, text, text) to service_role;

-- The agent's verdict: one 1–5 score per competency of the track, each with
-- its evidence, a short summary and any flags. The numbers that rank the
-- candidate are computed here from those scores and the test.
create or replace function public.screening_complete(
  p_session uuid,
  p_scores  jsonb,
  p_summary text,
  p_flags   text[] default '{}'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s          public.screening_sessions;
  v_comp     jsonb;
  v_key      text;
  v_weight   numeric;
  v_score    int;
  v_sum      numeric := 0;
  v_wsum     numeric := 0;
  v_clean    jsonb := '{}'::jsonb;
  v_interview int;
  v_overall  int;
begin
  select * into s from public.screening_sessions x where x.id = p_session for update;
  if s.id is null or s.status not in ('interview', 'scoring') then
    raise exception 'screening_not_open';
  end if;
  if p_scores is null or jsonb_typeof(p_scores) <> 'object' then
    raise exception 'bad_scores';
  end if;

  for v_comp in
    select e.v from public.screening_tracks t, jsonb_array_elements(t.competencies) as e(v)
     where t.code = s.track_code
  loop
    v_key := v_comp ->> 'key';
    v_weight := coalesce((v_comp ->> 'weight')::numeric, 1);
    begin
      v_score := (p_scores -> v_key ->> 'score')::int;
    exception when others then
      raise exception 'bad_scores';
    end;
    if v_score is null or v_score not between 1 and 5 then
      raise exception 'bad_scores';
    end if;
    v_sum := v_sum + v_weight * v_score;
    v_wsum := v_wsum + v_weight;
    v_clean := v_clean || jsonb_build_object(v_key, jsonb_build_object(
      'score', v_score,
      'evidence', left(coalesce(p_scores -> v_key ->> 'evidence', ''), 600)));
  end loop;
  if v_wsum = 0 then
    raise exception 'bad_scores';
  end if;

  v_interview := round(100 * ((v_sum / v_wsum) - 1) / 4)::int;
  v_overall := public._screening_overall(s.test_score, v_interview);

  update public.screening_sessions
     set scores          = v_clean,
         interview_score = v_interview,
         overall         = v_overall,
         recommendation  = public._screening_recommendation(v_overall),
         summary         = left(coalesce(p_summary, ''), 1200),
         flags           = (select coalesce(array_agg(distinct f), '{}')
                              from unnest(s.flags || coalesce(p_flags, '{}')) f
                             where f ~ '^[a-z_]{2,40}$'),
         status          = 'completed',
         completed_at    = now(),
         updated_at      = now()
   where id = s.id;

  return jsonb_build_object('overall', v_overall,
                            'recommendation', public._screening_recommendation(v_overall));
end;
$$;

revoke all on function public.screening_complete(uuid, jsonb, text, text[]) from public, anon, authenticated;
grant execute on function public.screening_complete(uuid, jsonb, text, text[]) to service_role;

-- Time limits: an unanswered invitation or a test left open expires; an
-- interview left idle for a day goes to scoring with what it has (the agent
-- scores it). Run by cron.
create or replace function public.expire_screening_sessions()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int := 0;
  v_m int;
begin
  update public.screening_sessions
     set status = 'expired', updated_at = now()
   where status = 'invited' and expires_at < now();
  get diagnostics v_m = row_count; v_n := v_n + v_m;

  update public.screening_sessions
     set status = 'expired', flags = array_append(flags, 'test_timeout'), updated_at = now()
   where status = 'testing' and test_deadline + interval '2 minutes' < now();
  get diagnostics v_m = row_count; v_n := v_n + v_m;

  update public.screening_sessions s
     set status = case
                    when exists (select 1 from jsonb_array_elements(s.transcript) t
                                  where t ->> 'role' = 'candidate') then 'scoring'
                    else 'expired'
                  end,
         flags = array_append(s.flags, 'interview_unfinished'),
         updated_at = now()
   where s.status = 'interview' and s.updated_at < now() - interval '24 hours';
  get diagnostics v_m = row_count; v_n := v_n + v_m;
  return v_n;
end;
$$;

revoke all on function public.expire_screening_sessions() from public, anon, authenticated;
grant execute on function public.expire_screening_sessions() to service_role;

-- ---------------------------------------------------------------------------
-- 9. Admin
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_ai_screening(
  p_enabled       boolean default null,
  p_pilot_monthly int     default null,
  p_packs         jsonb   default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_value jsonb;
  v_size  text;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_pilot_monthly is not null and p_pilot_monthly < 0 then
    raise exception 'bad_pilot_monthly';
  end if;
  if p_packs is not null then
    if jsonb_typeof(p_packs) <> 'object' then raise exception 'bad_packs'; end if;
    for v_size in select jsonb_object_keys(p_packs) loop
      if v_size !~ '^[1-9][0-9]{0,3}$'
         or jsonb_typeof(p_packs -> v_size) <> 'number'
         or (p_packs ->> v_size)::numeric <= 0 then
        raise exception 'bad_packs';
      end if;
    end loop;
  end if;

  update public.platform_settings
     set value = value
                 || case when p_enabled is null then '{}'::jsonb
                         else jsonb_build_object('enabled', p_enabled) end
                 || case when p_pilot_monthly is null then '{}'::jsonb
                         else jsonb_build_object('pilot_monthly', p_pilot_monthly) end
                 || case when p_packs is null then '{}'::jsonb
                         else jsonb_build_object('packs', p_packs) end
   where key = 'ai_screening'
  returning value into v_value;

  perform public.admin_audit('ai_screening.settings', 'platform_settings', 'ai_screening',
    jsonb_build_object('enabled', p_enabled, 'pilot_monthly', p_pilot_monthly, 'packs', p_packs));
  return v_value;
end;
$$;

revoke all on function public.admin_set_ai_screening(boolean, int, jsonb) from public, anon;
grant execute on function public.admin_set_ai_screening(boolean, int, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 10. Seed: two tracks and their test banks
-- ---------------------------------------------------------------------------
insert into public.screening_tracks
  (code, category_slugs, name, competencies, interview_guide, test_size, test_minutes)
values
('retail_sales', array['retail'],
 '{"uz": "Sotuvchi / kassir", "ru": "Продавец / кассир", "en": "Sales floor / cashier"}',
 $json$[
  {"key": "customer_service", "weight": 1.2,
   "name": {"uz": "Mijozga xizmat", "ru": "Обслуживание клиентов", "en": "Customer service"},
   "rubric": {"1": "No customer focus; dismissive or no relevant example.",
              "3": "Polite and helpful in routine cases; a general rather than concrete example.",
              "5": "Concrete example of going beyond the routine for a customer, with a clear positive outcome."}},
  {"key": "selling", "weight": 1.0,
   "name": {"uz": "Sotish va tavsiya", "ru": "Продажи и рекомендации", "en": "Selling and recommending"},
   "rubric": {"1": "Waits passively; no idea how to suggest or add a product.",
              "3": "Suggests a related product when asked or in obvious cases.",
              "5": "Finds out the need first, then offers fitting additions naturally; can describe a real case."}},
  {"key": "cash_accuracy", "weight": 1.0,
   "name": {"uz": "Kassa va hisob aniqligi", "ru": "Касса и точность расчётов", "en": "Cash handling and accuracy"},
   "rubric": {"1": "Careless about money; no habits that prevent shortages.",
              "3": "Counts change and checks receipts; basic habits.",
              "5": "Clear routine (count, recheck, report shortages at once) and experience handling a discrepancy honestly."}},
  {"key": "reliability", "weight": 1.0,
   "name": {"uz": "Masʼuliyat va intizom", "ru": "Ответственность и дисциплина", "en": "Reliability"},
   "rubric": {"1": "Lateness or no-shows treated as normal; blames others.",
              "3": "Generally on time; would warn the manager if late.",
              "5": "Concrete examples of punctuality, keeping shifts, taking responsibility for a mistake."}},
  {"key": "conflict", "weight": 1.0,
   "name": {"uz": "Nizoli vaziyatlar", "ru": "Конфликтные ситуации", "en": "Handling conflict"},
   "rubric": {"1": "Argues back or ignores an upset customer.",
              "3": "Stays calm and calls the manager.",
              "5": "Listens, acknowledges, offers a solution within the rules, and can show a real case that ended well."}}
 ]$json$::jsonb,
 $json${
  "uz": [
   {"competency": "customer_service", "question": "Mijozni juda xursand qilgan bir holatni aytib bering: nima boʻldi va siz nima qildingiz?"},
   {"competency": "selling", "question": "Mijoz faqat bitta mahsulot olgani kirdi. Unga yana nimani va qanday taklif qilardingiz? Misol keltiring."},
   {"competency": "cash_accuracy", "question": "Kassa yoki pul bilan ishlaganmisiz? Kamomad boʻlmasligi uchun har kuni nima qilasiz?"},
   {"competency": "reliability", "question": "Oldingi ishingizda vaqtida kelish va smenalar qanday boʻlgan? Kechikadigan boʻlsangiz nima qilasiz?"},
   {"competency": "conflict", "question": "Qoʻpol yoki asabiy mijoz bilan boʻlgan bir holatni aytib bering. U qanday tugadi?"}
  ],
  "ru": [
   {"competency": "customer_service", "question": "Расскажите о случае, когда вы особенно порадовали покупателя: что произошло и что вы сделали?"},
   {"competency": "selling", "question": "Покупатель зашёл за одним товаром. Что ещё и как вы бы ему предложили? Приведите пример."},
   {"competency": "cash_accuracy", "question": "Работали ли вы с кассой или деньгами? Что вы делаете каждый день, чтобы не было недостачи?"},
   {"competency": "reliability", "question": "Как на прошлой работе было с пунктуальностью и сменами? Что вы делаете, если опаздываете?"},
   {"competency": "conflict", "question": "Расскажите о случае с грубым или раздражённым покупателем. Чем он закончился?"}
  ]
 }$json$::jsonb,
 8, 12),
('call_center', array['support', 'sales'],
 '{"uz": "Call-markaz operatori", "ru": "Оператор колл-центра", "en": "Call centre operator"}',
 $json$[
  {"key": "communication", "weight": 1.2,
   "name": {"uz": "Aniq va xushmuomala nutq", "ru": "Ясная и вежливая речь", "en": "Clear, polite communication"},
   "rubric": {"1": "Confusing, curt or rude answers; hard to follow.",
              "3": "Clear and polite, but generic.",
              "5": "Structured, warm and concise; adapts tone to the person; clear in writing too."}},
  {"key": "needs_discovery", "weight": 1.0,
   "name": {"uz": "Tinglash va ehtiyojni aniqlash", "ru": "Слушание и выявление потребности", "en": "Listening and needs discovery"},
   "rubric": {"1": "Talks over the customer; jumps to an offer.",
              "3": "Asks some questions before offering.",
              "5": "Uses open questions, summarises what was heard, and ties the offer to the stated need."}},
  {"key": "objections", "weight": 1.2,
   "name": {"uz": "Eʼtirozlar bilan ishlash", "ru": "Работа с возражениями", "en": "Handling objections"},
   "rubric": {"1": "Gives up at the first no, or pressures the customer.",
              "3": "Repeats the benefits when the customer objects.",
              "5": "Finds the reason behind the objection, answers it honestly, and agrees a next step."}},
  {"key": "resilience", "weight": 1.0,
   "name": {"uz": "Stressga chidamlilik", "ru": "Стрессоустойчивость", "en": "Resilience"},
   "rubric": {"1": "Rejection or a heavy call load clearly throws them off.",
              "3": "Copes with routine pressure.",
              "5": "Concrete ways to recover after a hard call and keep the pace; can show a real example."}},
  {"key": "accuracy", "weight": 0.8,
   "name": {"uz": "Skript va maʼlumotga aniqlik", "ru": "Точность в скрипте и данных", "en": "Script and data accuracy"},
   "rubric": {"1": "Ignores the script or the records; careless with data.",
              "3": "Follows the script and fills records.",
              "5": "Follows the process, records accurately, keeps customer data private, and says so unprompted."}}
 ]$json$::jsonb,
 $json${
  "uz": [
   {"competency": "communication", "question": "Tasavvur qiling: siz bizning kompaniyadan mijozga birinchi marta qoʻngʻiroq qilyapsiz. Suhbatni qanday boshlaysiz? Aynan aytadigan soʻzlaringizni yozing."},
   {"competency": "needs_discovery", "question": "Mijoz nima kerakligini aniq bilmaydi. Uning ehtiyojini bilish uchun qanday savollar berasiz?"},
   {"competency": "objections", "question": "Mijoz «qimmat» yoki «oʻylab koʻraman» dedi. Nima deb javob berasiz? Real holatdan misol boʻlsa, ayting."},
   {"competency": "resilience", "question": "Ketma-ket bir nechta mijoz rad etsa yoki qoʻpollik qilsa, oʻzingizni qanday tiklaysiz?"},
   {"competency": "accuracy", "question": "Qoʻngʻiroqdan keyin mijoz maʼlumotlarini tizimga qanday kiritasiz? Xato qilsangiz nima qilasiz?"}
  ],
  "ru": [
   {"competency": "communication", "question": "Представьте: вы впервые звоните клиенту от нашей компании. Как вы начнёте разговор? Напишите слова, которые скажете."},
   {"competency": "needs_discovery", "question": "Клиент сам точно не знает, что ему нужно. Какие вопросы вы зададите, чтобы понять его потребность?"},
   {"competency": "objections", "question": "Клиент говорит «дорого» или «я подумаю». Что вы ответите? Если был реальный случай, расскажите."},
   {"competency": "resilience", "question": "Если несколько клиентов подряд отказывают или грубят, как вы восстанавливаетесь?"},
   {"competency": "accuracy", "question": "Как вы вносите данные клиента в систему после звонка? Что делаете, если ошиблись?"}
  ]
 }$json$::jsonb,
 8, 12)
on conflict (code) do nothing;

insert into public.screening_test_items (track_code, lang, competency, prompt, options, correct)
select v.track_code, v.lang, v.competency, v.prompt, v.options::jsonb, v.correct
  from (values
  -- ── retail_sales · uz ────────────────────────────────────────────────────
  ('retail_sales', 'uz', 'cash_accuracy',
   'Xarid 37 000 soʻm. Mijoz 50 000 soʻm berdi. Qancha qaytim berasiz?',
   '["13 000 soʻm", "12 000 soʻm", "23 000 soʻm", "17 000 soʻm"]', 0),
  ('retail_sales', 'uz', 'cash_accuracy',
   'Mahsulot narxi 12 500 soʻm, mijoz 3 dona oldi. Jami qancha?',
   '["36 500 soʻm", "37 500 soʻm", "35 000 soʻm", "38 000 soʻm"]', 1),
  ('retail_sales', 'uz', 'cash_accuracy',
   'Narx 80 000 soʻm, chegirma 10 %. Chegirmadan keyingi narx qancha?',
   '["70 000 soʻm", "78 000 soʻm", "72 000 soʻm", "88 000 soʻm"]', 2),
  ('retail_sales', 'uz', 'cash_accuracy',
   'Olmaning 1 kg i 14 000 soʻm, uzumning 1 kg i 30 000 soʻm. Mijoz 2 kg olma va 500 g uzum oldi. Jami qancha?',
   '["43 000 soʻm", "58 000 soʻm", "44 000 soʻm", "29 000 soʻm"]', 0),
  ('retail_sales', 'uz', 'cash_accuracy',
   'Smena oxirida kassada 20 000 soʻm kam chiqdi. Toʻgʻri harakat qaysi?',
   '["Hech kimga aytmay, oʻz pulimdan qoʻyaman", "Rahbarga darhol aytaman va cheklarni birga tekshiramiz", "Ertangi tushumdan toʻldiraman", "Hamkasbimni ayblayman"]', 1),
  ('retail_sales', 'uz', 'cash_accuracy',
   'Karta orqali toʻlov «oʻtmadi», mijoz esa kartasidan pul yechildi deyapti. Nima qilasiz?',
   '["Yana bir marta toʻlov olaman", "Terminal tarixini tekshiraman, rahbarga aytaman va mijozga bank qaytarishini tushuntiraman", "Mijozni yolgʻonchi deyman", "Mahsulotni bermayman va ketishini aytaman"]', 1),
  ('retail_sales', 'uz', 'customer_service',
   'Navbat uzun, mijoz asabiylashyapti. Eng toʻgʻri harakat?',
   '["Eʼtibor bermayman", "Kutgani uchun uzr soʻrayman, tezroq xizmat qilaman, kerak boʻlsa hamkasbni chaqiraman", "Unga navbatdan oldin kelolmasligini qattiq aytaman", "Kassani yopib, tanaffusga chiqaman"]', 1),
  ('retail_sales', 'uz', 'customer_service',
   'Mijoz siz bilmagan mahsulot haqida soʻradi. Nima qilasiz?',
   '["Taxminan javob beraman", "Bilmasligimni aytib, aniqlab beraman yoki hamkasbdan soʻrayman", "Bunday mahsulot yoʻq deyman", "Boshqa doʻkonga yuboraman"]', 1),
  ('retail_sales', 'uz', 'customer_service',
   'Mijoz muddati oʻtgan mahsulotni koʻrsatdi. Nima qilasiz?',
   '["Uzr soʻrayman, almashtiraman va rahbarga aytaman", "Uning oʻzi koʻrishi kerak edi deyman", "Mahsulotni javonga qaytaraman", "Hech narsa qilmayman"]', 0),
  ('retail_sales', 'uz', 'selling',
   'Mijoz telefon gʻilofini oldi. Qaysi taklif eng oʻrinli?',
   '["Yangi muzlatkich", "Ekran himoya oynasi", "Taklif qilmayman, bu majburlash", "Eng qimmat telefon"]', 1),
  ('retail_sales', 'uz', 'selling',
   'Taklif qilishdan oldin eng muhimi nima?',
   '["Eng qimmat mahsulotni koʻrsatish", "Mijozga nima kerakligini soʻrab bilish", "Chegirmani darhol aytish", "Mijoz ketmasligi uchun gapirib turish"]', 1),
  ('retail_sales', 'uz', 'reliability',
   'Ishga 15 daqiqa kechikadigan boʻldingiz. Toʻgʻri harakat?',
   '["Hech kimga aytmay kelaveraman", "Oldindan rahbarga qoʻngʻiroq qilib, qachon kelishimni aytaman", "Bugun umuman bormayman", "Hamkasbimga keyin aytib qoʻyaman"]', 1),
  ('retail_sales', 'uz', 'conflict',
   'Mijoz chekisiz mahsulotni qaytarmoqchi. Nima qilasiz?',
   '["Darhol qattiq rad etaman", "Doʻkon qoidasini tushuntiraman va rahbar bilan birga hal qilaman", "Pulini oʻz choʻntagimdan beraman", "Gapiga quloq solmayman"]', 1),
  -- ── retail_sales · ru ────────────────────────────────────────────────────
  ('retail_sales', 'ru', 'cash_accuracy',
   'Покупка на 37 000 сум. Покупатель дал 50 000 сум. Сколько сдачи?',
   '["13 000 сум", "12 000 сум", "23 000 сум", "17 000 сум"]', 0),
  ('retail_sales', 'ru', 'cash_accuracy',
   'Товар стоит 12 500 сум, покупатель взял 3 штуки. Сколько всего?',
   '["36 500 сум", "37 500 сум", "35 000 сум", "38 000 сум"]', 1),
  ('retail_sales', 'ru', 'cash_accuracy',
   'Цена 80 000 сум, скидка 10 %. Сколько после скидки?',
   '["70 000 сум", "78 000 сум", "72 000 сум", "88 000 сум"]', 2),
  ('retail_sales', 'ru', 'cash_accuracy',
   'Яблоки — 14 000 сум за кг, виноград — 30 000 сум за кг. Покупатель взял 2 кг яблок и 500 г винограда. Сколько всего?',
   '["43 000 сум", "58 000 сум", "44 000 сум", "29 000 сум"]', 0),
  ('retail_sales', 'ru', 'cash_accuracy',
   'В конце смены в кассе не хватает 20 000 сум. Что правильно сделать?',
   '["Молча доложить из своих денег", "Сразу сообщить руководителю и вместе проверить чеки", "Покрыть из завтрашней выручки", "Обвинить коллегу"]', 1),
  ('retail_sales', 'ru', 'cash_accuracy',
   'Оплата картой «не прошла», а покупатель говорит, что деньги списались. Что вы сделаете?',
   '["Проведу оплату ещё раз", "Проверю историю терминала, сообщу руководителю и объясню, что банк вернёт деньги", "Скажу, что он обманывает", "Не отдам товар и попрошу уйти"]', 1),
  ('retail_sales', 'ru', 'customer_service',
   'Очередь длинная, покупатель нервничает. Что лучше всего сделать?',
   '["Не обращать внимания", "Извиниться за ожидание, обслуживать быстрее, при необходимости позвать коллегу", "Резко сказать, чтобы ждал", "Закрыть кассу и уйти на перерыв"]', 1),
  ('retail_sales', 'ru', 'customer_service',
   'Покупатель спрашивает о товаре, который вы не знаете. Что вы сделаете?',
   '["Отвечу наугад", "Скажу, что уточню, и узнаю сам или спрошу коллегу", "Скажу, что такого товара нет", "Отправлю в другой магазин"]', 1),
  ('retail_sales', 'ru', 'customer_service',
   'Покупатель показал просроченный товар. Что вы сделаете?',
   '["Извинюсь, заменю и сообщу руководителю", "Скажу, что он сам должен был смотреть", "Верну товар на полку", "Ничего"]', 0),
  ('retail_sales', 'ru', 'selling',
   'Покупатель взял чехол для телефона. Какое предложение уместнее всего?',
   '["Новый холодильник", "Защитное стекло для экрана", "Ничего, это навязывание", "Самый дорогой телефон"]', 1),
  ('retail_sales', 'ru', 'selling',
   'Что важнее всего перед тем, как что-то предложить?',
   '["Показать самый дорогой товар", "Узнать, что нужно покупателю", "Сразу назвать скидку", "Говорить без остановки, чтобы не ушёл"]', 1),
  ('retail_sales', 'ru', 'reliability',
   'Вы опаздываете на работу на 15 минут. Что правильно сделать?',
   '["Прийти, никого не предупредив", "Заранее позвонить руководителю и сказать, когда буду", "Сегодня вообще не идти", "Потом сказать коллеге"]', 1),
  ('retail_sales', 'ru', 'conflict',
   'Покупатель хочет вернуть товар без чека. Что вы сделаете?',
   '["Сразу резко откажу", "Объясню правила магазина и решу вопрос вместе с руководителем", "Отдам деньги из своего кармана", "Не стану слушать"]', 1),
  -- ── call_center · uz ─────────────────────────────────────────────────────
  ('call_center', 'uz', 'communication',
   'Chiquvchi qoʻngʻiroqni qanday boshlash toʻgʻri?',
   '["Darhol mahsulot narxini aytaman", "Salomlashaman, oʻzimni va kompaniyani tanishtiraman, gaplashishga qulaymi deb soʻrayman", "«Gapira olasizmi?» deb boshlayman, oʻzimni tanishtirmayman", "Mijoz oʻzi gapirishini kutaman"]', 1),
  ('call_center', 'uz', 'communication',
   'Mijoz qoʻngʻiroqda baqiryapti. Eng toʻgʻri harakat?',
   '["Men ham ovozimni koʻtaraman", "Xotirjam tinglayman, noqulaylik uchun uzr soʻrayman va yechim taklif qilaman", "Qoʻngʻiroqni uzaman", "Indamay turaman"]', 1),
  ('call_center', 'uz', 'needs_discovery',
   'Mijozning ehtiyojini bilish uchun eng yaxshi savol qaysi?',
   '["Olasizmi yoki yoʻqmi?", "Buni qaysi maqsadda ishlatmoqchisiz?", "Sizga arzonrogʻi kerakmi?", "Nega hali olmadingiz?"]', 1),
  ('call_center', 'uz', 'needs_discovery',
   'Mijoz uzoq gapirib, asosiy fikrini yashirib qoʻydi. Nima qilasiz?',
   '["Gapini boʻlib, oʻz taklifimni aytaman", "Eshitganimni qisqa qaytarib, toʻgʻri tushundimmi deb soʻrayman", "Keyingi mijozga oʻtaman", "Mavzuni oʻzgartiraman"]', 1),
  ('call_center', 'uz', 'objections',
   'Mijoz «qimmat» dedi. Eng yaxshi javob?',
   '["Unda xayr", "Nima uchun qimmat tuyulganini soʻrayman va narxi nimani berishini tushuntiraman", "Darhol eng katta chegirmani beraman", "Boshqalar ham olishyapti deb bosim qilaman"]', 1),
  ('call_center', 'uz', 'objections',
   'Mijoz «oʻylab koʻraman» dedi. Nima qilasiz?',
   '["Bugunoq olmasa narx oshadi deb qoʻrqitaman", "Nimani oʻylab koʻrmoqchi ekanini soʻrayman va keyingi qoʻngʻiroq vaqtini kelishaman", "Boshqa qoʻngʻiroq qilmayman", "Qayta-qayta qoʻngʻiroq qilaman"]', 1),
  ('call_center', 'uz', 'objections',
   'Mijozning savoliga javobni bilmaysiz. Nima qilasiz?',
   '["Taxminan javob beraman", "Aniqlab, oʻzim qayta qoʻngʻiroq qilishimni va qachonligini aytaman", "Bunday savol berilmaydi deyman", "Mavzuni oʻzgartiraman"]', 1),
  ('call_center', 'uz', 'resilience',
   'Ketma-ket uchta mijoz rad etdi, kayfiyat tushdi. Toʻgʻri yoʻl?',
   '["Ishni tashlab ketaman", "Qisqa tanaffus qilib, nima xato boʻlganini tahlil qilaman va davom etaman", "Keyingi mijozga qoʻpollik qilaman", "Qoʻngʻiroq qilmay vaqt oʻtkazaman"]', 1),
  ('call_center', 'uz', 'accuracy',
   'Kunlik reja 120 ta qoʻngʻiroq, ish kuni 8 soat. Soatiga oʻrtacha nechta qoʻngʻiroq kerak?',
   '["12", "15", "20", "10"]', 1),
  ('call_center', 'uz', 'accuracy',
   '200 ta qoʻngʻiroqdan 30 tasi sotuv bilan tugadi. Konversiya necha foiz?',
   '["30 %", "20 %", "15 %", "6 %"]', 2),
  ('call_center', 'uz', 'accuracy',
   'Mijoz boshqa mijozning telefon raqamini soʻradi. Nima qilasiz?',
   '["Beraman", "Boshqa mijozlar maʼlumotini bera olmasligimni tushuntiraman", "Rahbar koʻrmasa beraman", "Faqat yarmini aytaman"]', 1),
  ('call_center', 'uz', 'accuracy',
   'Tizimga mijoz maʼlumotini xato kiritganingizni payqadingiz. Nima qilasiz?',
   '["Hech kimga aytmayman", "Darhol tuzataman va kerak boʻlsa rahbarga aytaman", "Mijozning oʻzi tuzatsin", "Keyingi oy tuzataman"]', 1),
  -- ── call_center · ru ─────────────────────────────────────────────────────
  ('call_center', 'ru', 'communication',
   'Как правильно начать исходящий звонок?',
   '["Сразу назвать цену товара", "Поздороваться, представиться, назвать компанию и спросить, удобно ли говорить", "Начать с «Говорить можете?», не представляясь", "Ждать, пока клиент заговорит"]', 1),
  ('call_center', 'ru', 'communication',
   'Клиент кричит в трубку. Что лучше всего сделать?',
   '["Тоже повысить голос", "Спокойно выслушать, извиниться за неудобство и предложить решение", "Положить трубку", "Молчать"]', 1),
  ('call_center', 'ru', 'needs_discovery',
   'Какой вопрос лучше всего помогает понять потребность клиента?',
   '["Берёте или нет?", "Для чего вы планируете это использовать?", "Вам подешевле?", "Почему вы ещё не купили?"]', 1),
  ('call_center', 'ru', 'needs_discovery',
   'Клиент долго говорит, и главное теряется. Что вы сделаете?',
   '["Перебью и скажу своё предложение", "Коротко перескажу услышанное и спрошу, правильно ли понял", "Перейду к следующему клиенту", "Сменю тему"]', 1),
  ('call_center', 'ru', 'objections',
   'Клиент говорит «дорого». Лучший ответ?',
   '["Тогда до свидания", "Спрошу, почему кажется дорого, и объясню, что даёт эта цена", "Сразу дам максимальную скидку", "Надавлю: все уже берут"]', 1),
  ('call_center', 'ru', 'objections',
   'Клиент говорит «я подумаю». Что вы сделаете?',
   '["Напугаю, что завтра цена вырастет", "Спрошу, что именно он хочет обдумать, и договорюсь о времени следующего звонка", "Больше не позвоню", "Буду звонить снова и снова"]', 1),
  ('call_center', 'ru', 'objections',
   'Вы не знаете ответа на вопрос клиента. Что вы сделаете?',
   '["Отвечу наугад", "Уточню и скажу, что перезвоню сам и когда именно", "Скажу, что такие вопросы не задают", "Сменю тему"]', 1),
  ('call_center', 'ru', 'resilience',
   'Три клиента подряд отказали, настроение упало. Что правильно?',
   '["Бросить работу", "Сделать короткий перерыв, разобрать, что пошло не так, и продолжить", "Нагрубить следующему клиенту", "Тянуть время и не звонить"]', 1),
  ('call_center', 'ru', 'accuracy',
   'План — 120 звонков в день, рабочий день 8 часов. Сколько звонков в час в среднем?',
   '["12", "15", "20", "10"]', 1),
  ('call_center', 'ru', 'accuracy',
   'Из 200 звонков 30 закончились продажей. Какая конверсия?',
   '["30 %", "20 %", "15 %", "6 %"]', 2),
  ('call_center', 'ru', 'accuracy',
   'Клиент просит телефон другого клиента. Что вы сделаете?',
   '["Дам", "Объясню, что не могу передавать данные других клиентов", "Дам, если руководитель не видит", "Скажу только половину"]', 1),
  ('call_center', 'ru', 'accuracy',
   'Вы заметили, что внесли данные клиента в систему с ошибкой. Что вы сделаете?',
   '["Никому не скажу", "Сразу исправлю и при необходимости сообщу руководителю", "Пусть клиент сам исправляет", "Исправлю в следующем месяце"]', 1)
  ) as v(track_code, lang, competency, prompt, options, correct)
 where not exists (select 1 from public.screening_test_items);

-- ---------------------------------------------------------------------------
-- 11. Cron: the time limits
-- ---------------------------------------------------------------------------
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'yolla-screening-expire', '*/10 * * * *',
      $job$ select public.expire_screening_sessions(); $job$
    );
  end if;
end
$do$;
