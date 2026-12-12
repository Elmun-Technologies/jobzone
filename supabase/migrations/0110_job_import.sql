-- 0110_job_import.sql
-- Vacancy import: the platform gathers vacancies from public sources an admin
-- lists (Telegram channels' public t.me/s pages, RSS feeds, web listing
-- pages) and turns each into an ordinary `jobs` row, so it reaches both apps,
-- the Telegram network and the saved-search alerts the same way a vacancy an
-- employer posts does.
--
-- Flow:
--   import_sources (admin)  ->  job-import edge fn (cron below, service role)
--     claim_import_sources() ->  the sources that are due, each to one run
--     fetches new posts      ->  imported_posts (one row per post, deduped)
--     claim_import_posts()   ->  the next unread post, to one reader
--     reads each post        ->  import_vacancy(post, vacancy jsonb)
--                                -> ownerless company + jobs row
--
-- Nobody has to press anything: the cron at the end of this file calls the
-- function every two minutes, a source is read every `interval_minutes`, and
-- a vacancy is opened as soon as it is read.
--
-- An imported vacancy:
--   * belongs to an ownerless company keyed by the employer's name
--     (`companies.import_key`), or to one named after the source when the
--     post names no employer. It is never attached to a company somebody owns.
--   * carries `source_name` / `source_url` / `source_contact`, which the
--     clients show in place of the apply button: nobody on the platform
--     would receive an application, so applying is refused here too.
--   * is opened straight away. It is held as a draft for an admin only when
--     its source has `auto_publish` off, or when it shows a fraud signal
--     (job_scam_signals, 0106): an advert nobody on the platform wrote is not
--     published on trust when it asks the applicant for money.
--   * still goes through every trigger on `jobs` (scam flags, Telegram
--     channel post, IndexNow, alerts).

-- ---------------------------------------------------------------------------
-- 1. Sources
-- ---------------------------------------------------------------------------
create table if not exists public.import_sources (
  id                  uuid primary key default gen_random_uuid(),
  kind                text not null check (kind in ('telegram', 'rss', 'web')),
  -- telegram: the channel's public username (no @); rss/web: an https URL.
  handle              text not null,
  title               text,
  default_region      text,
  default_category_id uuid references public.job_categories(id) on delete set null,
  auto_publish        boolean not null default true,
  is_active           boolean not null default true,
  interval_minutes    int not null default 30
                        check (interval_minutes between 5 and 1440),
  last_run_at         timestamptz,
  -- telegram: the highest post number already read.
  last_cursor         text,
  last_error          text,
  last_found          int not null default 0,
  created_at          timestamptz not null default now(),
  unique (kind, handle)
);

alter table public.import_sources enable row level security;
drop policy if exists "import sources readable by admins" on public.import_sources;
create policy "import sources readable by admins"
  on public.import_sources for select to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- 2. Posts read from a source
-- ---------------------------------------------------------------------------
create table if not exists public.imported_posts (
  id           uuid primary key default gen_random_uuid(),
  source_id    uuid not null references public.import_sources(id) on delete cascade,
  external_id  text not null,
  external_url text,
  -- md5 of the whitespace-collapsed text: the same advert reposted by
  -- another channel is read once.
  text_hash    text not null,
  raw_text     text not null,
  posted_at    timestamptz,
  status       text not null default 'new'
                 check (status in ('new', 'imported', 'not_vacancy',
                                   'duplicate', 'rejected', 'failed')),
  reason       text,
  attempts     int not null default 0,
  job_ids      uuid[] not null default '{}',
  created_at   timestamptz not null default now(),
  processed_at timestamptz,
  -- Set by claim_import_posts(): a run is reading this post right now.
  claimed_at   timestamptz,
  unique (source_id, external_id)
);

create index if not exists imported_posts_status_idx
  on public.imported_posts (status, created_at);
create index if not exists imported_posts_text_hash_idx
  on public.imported_posts (text_hash);

alter table public.imported_posts enable row level security;
drop policy if exists "imported posts readable by admins" on public.imported_posts;
create policy "imported posts readable by admins"
  on public.imported_posts for select to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- 3. Where an imported vacancy came from
-- ---------------------------------------------------------------------------
alter table public.jobs
  add column if not exists source_name        text,
  add column if not exists source_url         text,
  add column if not exists source_contact     text,
  add column if not exists import_fingerprint text;

create index if not exists jobs_import_fingerprint_idx
  on public.jobs (import_fingerprint)
  where import_fingerprint is not null;

alter table public.companies
  add column if not exists import_key text;

create unique index if not exists companies_import_key_idx
  on public.companies (import_key)
  where import_key is not null and owner_id is null;

-- Clients never write these. An employer setting source_url on their own
-- vacancy would swap its apply button for an outside link.
create or replace function public.guard_job_import_columns()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null
     or public.is_admin()
     or coalesce(current_setting('app.importing', true), '') = '1' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.source_name := null;
    new.source_url := null;
    new.source_contact := null;
    new.import_fingerprint := null;
  else
    new.source_name := old.source_name;
    new.source_url := old.source_url;
    new.source_contact := old.source_contact;
    new.import_fingerprint := old.import_fingerprint;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_job_import_columns on public.jobs;
create trigger trg_guard_job_import_columns
  before insert or update on public.jobs
  for each row execute function public.guard_job_import_columns();

create or replace function public.guard_company_import_key()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null
     or public.is_admin()
     or coalesce(current_setting('app.importing', true), '') = '1' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.import_key := null;
  else
    new.import_key := old.import_key;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_company_import_key on public.companies;
create trigger trg_guard_company_import_key
  before insert or update on public.companies
  for each row execute function public.guard_company_import_key();

-- Nobody on the platform reads applications to an imported vacancy.
create or replace function public.guard_application_imported_job()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.jobs j
     where j.id = new.job_id and j.source_url is not null
  ) then
    raise exception 'imported_job';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_application_imported_job on public.applications;
create trigger trg_guard_application_imported_job
  before insert on public.applications
  for each row execute function public.guard_application_imported_job();

-- ---------------------------------------------------------------------------
-- 4. job_feed: the source columns, appended (existing columns unchanged)
-- ---------------------------------------------------------------------------
-- The list up to `early_access_until` is 0109's, unchanged in name, type and
-- order, so `create or replace view` is enough. One rule is added to 0109's
-- early-access window: an imported vacancy is never in it. It takes no
-- applications here, and its contact is public at the source, so there is
-- nothing a subscription could open earlier.
create or replace view public.job_feed
  with (security_invoker = true) as
  select
    j.id,
    j.company_id,
    j.posted_by,
    j.title,
    j.description,
    j.responsibilities,
    j.requirements,
    j.benefits,
    j.category_id,
    j.job_type,
    j.experience_level,
    j.working_model,
    j.location,
    j.country,
    j.city,
    j.lat,
    j.lng,
    j.salary_min,
    j.salary_max,
    j.currency,
    j.salary_period,
    j.skills_required,
    j.status,
    j.applicants_count,
    j.views_count,
    j.posted_at,
    j.expires_at,
    j.created_at,
    j.updated_at,
    j.boosted_until,
    j.boost_kind,
    j.payout_frequency,
    j.address_text,
    j.schedule_pattern,
    j.hours_per_day,
    j.night_shift,
    j.formalization,
    j.screening_questions,
    j.women_friendly,
    j.driver_licenses,
    j.languages,
    j.salary_gross,
    j.require_cover_letter,
    j.disability_friendly,
    j.allow_incomplete_resume,
    j.show_phone_on_listing,
    case
      when j.show_phone_on_listing
       and (ea.until is null
            or j.posted_by = auth.uid()
            or (select public.has_entitlement('early_access')))
      then j.contact_phone
    end as contact_phone,
    j.publish_at,
    j.region,
    j.district,
    j.age_min,
    j.age_max,
    j.preferred_gender,
    j.start_availability,
    j.salary_display,
    j.education_required,
    j.work_hours,
    j.blocked_at,
    j.blocked_by,
    j.blocked_reason,
    (j.boosted_until is not null and j.boosted_until > now()) as boost_active,
    c.name        as company_name,
    c.logo_url    as company_logo_url,
    c.is_verified as company_is_verified,
    cat.name      as category_name,
    ea.until      as early_access_until,
    j.source_name,
    j.source_url,
    j.source_contact
  from public.jobs j
  join public.companies c on c.id = j.company_id
  left join public.job_categories cat on cat.id = j.category_id
  cross join lateral (
    select case
             when j.source_name is null
              and (select public.subscriptions_enabled())
             then public.job_early_access_until(
                    j.posted_at, j.salary_min, j.salary_max, j.currency,
                    j.salary_period, j.company_id)
           end as until
  ) ea
  where (j.expires_at is null or j.expires_at > now())
    and j.blocked_at is null
    and c.blocked_at is null;

-- ---------------------------------------------------------------------------
-- 5. import_vacancy — the edge function's one write (service role only)
-- ---------------------------------------------------------------------------
create or replace function public.import_region_names()
returns text[]
language sql
immutable
as $$
  select array[
    'Toshkent shahri', 'Toshkent viloyati', 'Andijon', 'Farg''ona',
    'Namangan', 'Samarqand', 'Buxoro', 'Navoiy', 'Qashqadaryo',
    'Surxondaryo', 'Jizzax', 'Sirdaryo', 'Xorazm', 'Qoraqalpog''iston'
  ]::text[];
$$;

-- Company names that differ only in case, spaces, quotes or punctuation
-- ("OOO «Korzinka»", "Korzinka") share one key. Legal forms are dropped.
create or replace function public.import_company_key(p_name text)
returns text
language sql
immutable
as $$
  select nullif(
    regexp_replace(
      regexp_replace(
        lower(coalesce(p_name, '')),
        '^(ooo|mchj|xk|ao|ltd|llc|ооо|ООО|чп|ЧП|ип|ИП|ао|АО)[[:space:]]+', ''),
      '[[:space:][:punct:]«»“”‘’ʻʼ]+', '', 'g'),
    '');
$$;

create or replace function public.import_vacancy(
  p_post_id uuid,
  p_vacancy jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post        public.imported_posts%rowtype;
  v_source      public.import_sources%rowtype;
  v_title       text := left(nullif(btrim(coalesce(p_vacancy->>'title', '')), ''), 120);
  v_company     text := left(nullif(btrim(coalesce(p_vacancy->>'company_name', '')), ''), 120);
  v_key         text;
  v_company_id  uuid;
  v_region      text := nullif(btrim(coalesce(p_vacancy->>'region', '')), '');
  v_city        text := left(nullif(btrim(coalesce(p_vacancy->>'city', '')), ''), 120);
  v_district    text := left(nullif(btrim(coalesce(p_vacancy->>'district', '')), ''), 120);
  v_job_type    text := nullif(btrim(coalesce(p_vacancy->>'job_type', '')), '');
  v_period      text := coalesce(nullif(btrim(coalesce(p_vacancy->>'salary_period', '')), ''), 'month');
  v_currency    text := upper(coalesce(nullif(btrim(coalesce(p_vacancy->>'currency', '')), ''), 'UZS'));
  v_min         numeric;
  v_max         numeric;
  v_phone       text := left(nullif(btrim(coalesce(p_vacancy->>'contact_phone', '')), ''), 32);
  v_contact     text := left(nullif(btrim(coalesce(p_vacancy->>'contact_telegram', '')), ''), 64);
  v_category_id uuid;
  v_fingerprint text;
  v_job_id      uuid;
  v_slug        text;
  v_publish     boolean;
  v_url         text;
  v_digits      text;
  v_title_key   text;
  v_desc        text := left(nullif(btrim(coalesce(p_vacancy->>'description', '')), ''), 5000);
  v_reqs        text := left(nullif(btrim(coalesce(p_vacancy->>'requirements', '')), ''), 3000);
  v_signals     text[] := '{}';
  v_label       text;
begin
  select * into v_post from public.imported_posts where id = p_post_id for update;
  if not found then raise exception 'post not found'; end if;
  select * into v_source from public.import_sources where id = v_post.source_id;
  if v_title is null then raise exception 'title is required'; end if;

  perform set_config('app.importing', '1', true);

  -- The source as people see it: its title, else the channel's name or the
  -- site's host (never a whole URL).
  v_label := coalesce(
    v_source.title,
    case when v_source.kind = 'telegram' then v_source.handle
         else regexp_replace(v_source.handle, '^https?://(www\.)?([^/?#]+).*$', '\2') end
  );

  -- Employer: the post's name, else the source itself.
  v_company := coalesce(v_company, v_label);
  v_key := coalesce(public.import_company_key(v_company), 'source:' || v_source.id::text);

  select id into v_company_id
    from public.companies
   where import_key = v_key and owner_id is null;
  if v_company_id is null then
    v_slug := coalesce(
      nullif(trim(both '-' from regexp_replace(lower(v_company), '[^a-z0-9]+', '-', 'g')), ''),
      'company'
    ) || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);
    insert into public.companies (name, slug, import_key)
    values (v_company, left(v_slug, 80), v_key)
    on conflict do nothing
    returning id into v_company_id;
    if v_company_id is null then
      select id into v_company_id
        from public.companies
       where import_key = v_key and owner_id is null;
    end if;
  end if;

  if v_region is not null and not (v_region = any (public.import_region_names())) then
    v_region := null;
  end if;
  v_region := coalesce(v_region, v_source.default_region);

  if v_job_type is not null and v_job_type not in
     ('full_time','part_time','contract','internship','temporary','rotational') then
    v_job_type := null;
  end if;
  if v_period not in ('hour','day','week','month','year','shift','task') then
    v_period := 'month';
  end if;
  if v_currency not in ('UZS','USD') then v_currency := 'UZS'; end if;

  begin
    v_min := nullif((p_vacancy->>'salary_min')::numeric, 0);
    v_max := nullif((p_vacancy->>'salary_max')::numeric, 0);
  exception when others then
    v_min := null;
    v_max := null;
  end;
  if v_min is not null and v_min < 0 then v_min := null; end if;
  if v_max is not null and v_max < 0 then v_max := null; end if;
  if v_min is not null and v_max is not null and v_min > v_max then
    v_max := null;
  end if;

  select id into v_category_id
    from public.job_categories
   where slug = nullif(btrim(coalesce(p_vacancy->>'category', '')), '');
  v_category_id := coalesce(v_category_id, v_source.default_category_id);

  -- A listing page links each vacancy to its own page; a channel post or a
  -- feed item is the vacancy's page itself.
  if v_source.kind = 'web' and coalesce(p_vacancy->>'url', '') ~* '^https?://[^[:space:]]+$' then
    v_url := left(p_vacancy->>'url', 500);
  end if;

  -- The same vacancy from two channels, or posted again next week. Channels
  -- repost each other with their own header and footer, so the text differs
  -- and the employer's name is often missing: the phone (else the Telegram
  -- contact) with the role is what stays the same. Only an advert with no
  -- contact at all is keyed by its employer and its own page.
  v_digits := right(nullif(regexp_replace(coalesce(v_phone, ''), '[^0-9]', '', 'g'), ''), 9);
  v_title_key := regexp_replace(lower(v_title), '[[:space:][:punct:]]+', ' ', 'g');
  v_fingerprint := md5(case
    when length(v_digits) >= 7 then 'p|' || v_digits
    when v_contact is not null then 't|' || lower(regexp_replace(v_contact, '^@', ''))
    else 'c|' || v_key || '|' || coalesce(v_url, '')
  end || '|' || v_title_key);
  -- Two readers can reach the same advert from two channels at once.
  perform pg_advisory_xact_lock(hashtext('import:' || v_fingerprint));
  select id into v_job_id
    from public.jobs
   where import_fingerprint = v_fingerprint
     and status <> 'closed'
     and created_at > now() - interval '30 days'
   limit 1;
  if v_job_id is not null then
    update public.imported_posts
       set status = case when status = 'imported' then status else 'duplicate' end,
           processed_at = now(),
           claimed_at = null
     where id = p_post_id;
    perform set_config('app.importing', '', true);
    return v_job_id;
  end if;

  -- An advert that asks the applicant for money, keeps a passport or promises
  -- an impossible wage waits for an admin, whatever the source's setting.
  begin
    v_signals := public.job_scam_signals(
      concat_ws(' ', v_title, v_desc, v_reqs),
      greatest(coalesce(v_min, 0), coalesce(v_max, 0)),
      v_currency,
      v_period
    );
  exception when others then
    v_signals := '{}';
  end;
  v_publish := v_source.auto_publish and cardinality(v_signals) = 0;

  insert into public.jobs (
    company_id, title, description, requirements, category_id, job_type,
    city, region, district, country, salary_min, salary_max, currency,
    salary_period, contact_phone, show_phone_on_listing,
    source_name, source_url, source_contact, import_fingerprint,
    status, posted_at, expires_at
  ) values (
    v_company_id,
    v_title,
    v_desc,
    v_reqs,
    v_category_id,
    v_job_type,
    coalesce(v_city, v_district, v_region),
    v_region,
    v_district,
    'Uzbekistan',
    v_min,
    v_max,
    v_currency,
    v_period,
    v_phone,
    v_phone is not null,
    v_label,
    coalesce(v_url, v_post.external_url, v_source.handle),
    v_contact,
    v_fingerprint,
    case when v_publish then 'open' else 'draft' end,
    now(),
    now() + interval '30 days'
  )
  returning id into v_job_id;

  update public.imported_posts
     set status = 'imported',
         job_ids = array_append(job_ids, v_job_id),
         reason = case when cardinality(v_signals) > 0
                       then 'held: ' || array_to_string(v_signals, ', ')
                       else reason end,
         processed_at = now(),
         claimed_at = null
   where id = p_post_id;

  -- The flag is transaction-local; clear it so nothing later in the same
  -- transaction inherits it.
  perform set_config('app.importing', '', true);
  return v_job_id;
end;
$$;

revoke all on function public.import_vacancy(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_vacancy(uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Admin RPCs
-- ---------------------------------------------------------------------------
create or replace function public.admin_upsert_import_source(
  p_id                  uuid default null,
  p_kind                text default null,
  p_handle              text default null,
  p_title               text default null,
  p_default_region      text default null,
  p_default_category_id uuid default null,
  p_auto_publish        boolean default true,
  p_is_active           boolean default true,
  p_interval_minutes    int default 30
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id     uuid;
  v_kind   text := lower(btrim(coalesce(p_kind, '')));
  v_handle text := btrim(coalesce(p_handle, ''));
  v_region text := nullif(btrim(coalesce(p_default_region, '')), '');
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if v_kind not in ('telegram', 'rss', 'web') then raise exception 'bad kind'; end if;

  if v_kind = 'telegram' then
    v_handle := regexp_replace(v_handle, '^(https?://)?(www\.)?(t\.me|telegram\.me)/(s/)?', '', 'i');
    v_handle := regexp_replace(v_handle, '^@', '');
    v_handle := regexp_replace(v_handle, '[/?#].*$', '');
    if v_handle !~ '^[A-Za-z][A-Za-z0-9_]{3,63}$' then
      raise exception 'bad telegram channel';
    end if;
    -- A channel name is case-insensitive: one spelling, one source.
    v_handle := lower(v_handle);
  elsif v_handle !~ '^https://[^[:space:]]+$' or length(v_handle) > 500 then
    raise exception 'bad url';
  end if;

  if v_region is not null and not (v_region = any (public.import_region_names())) then
    raise exception 'bad region';
  end if;

  if p_id is null then
    insert into public.import_sources (
      kind, handle, title, default_region, default_category_id,
      auto_publish, is_active, interval_minutes
    ) values (
      v_kind, v_handle, nullif(btrim(coalesce(p_title, '')), ''), v_region,
      p_default_category_id, coalesce(p_auto_publish, true),
      coalesce(p_is_active, true), greatest(5, least(1440, coalesce(p_interval_minutes, 30)))
    )
    returning id into v_id;
    perform public.admin_audit('import_source.create', 'import_source', v_id::text,
      jsonb_build_object('kind', v_kind, 'handle', v_handle, 'auto_publish', coalesce(p_auto_publish, true)));
  else
    update public.import_sources
       set kind = v_kind,
           handle = v_handle,
           title = nullif(btrim(coalesce(p_title, '')), ''),
           default_region = v_region,
           default_category_id = p_default_category_id,
           auto_publish = coalesce(p_auto_publish, true),
           is_active = coalesce(p_is_active, true),
           interval_minutes = greatest(5, least(1440, coalesce(p_interval_minutes, 30)))
     where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'source not found'; end if;
    perform public.admin_audit('import_source.update', 'import_source', v_id::text,
      jsonb_build_object('kind', v_kind, 'handle', v_handle, 'auto_publish', coalesce(p_auto_publish, true)));
  end if;
  return v_id;
end;
$$;

create or replace function public.admin_set_import_source_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  update public.import_sources set is_active = coalesce(p_active, false) where id = p_id;
  if not found then raise exception 'source not found'; end if;
  perform public.admin_audit('import_source.active', 'import_source', p_id::text,
    jsonb_build_object('active', coalesce(p_active, false)));
end;
$$;

create or replace function public.admin_set_import_source_auto_publish(p_id uuid, p_auto boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  update public.import_sources set auto_publish = coalesce(p_auto, false) where id = p_id;
  if not found then raise exception 'source not found'; end if;
  perform public.admin_audit('import_source.auto_publish', 'import_source', p_id::text,
    jsonb_build_object('auto_publish', coalesce(p_auto, false)));
end;
$$;

create or replace function public.admin_delete_import_source(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  delete from public.import_sources where id = p_id;
  if not found then raise exception 'source not found'; end if;
  perform public.admin_audit('import_source.delete', 'import_source', p_id::text, '{}'::jsonb);
end;
$$;

-- Publish or drop an imported draft. Only imported drafts: these RPCs are not
-- a way round an employer's own vacancy.
create or replace function public.admin_publish_imported_job(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  update public.jobs
     set status = 'open', posted_at = now()
   where id = p_job_id and source_url is not null and status = 'draft';
  if not found then raise exception 'not an imported draft'; end if;
  perform public.admin_audit('imported_job.publish', 'job', p_job_id::text, '{}'::jsonb);
end;
$$;

create or replace function public.admin_reject_imported_job(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  delete from public.jobs
   where id = p_job_id and source_url is not null and status = 'draft';
  if not found then raise exception 'not an imported draft'; end if;
  update public.imported_posts
     set status = 'rejected', processed_at = now()
   where p_job_id = any (job_ids);
  perform public.admin_audit('imported_job.reject', 'job', p_job_id::text, '{}'::jsonb);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'admin_upsert_import_source(uuid, text, text, text, text, uuid, boolean, boolean, int)',
    'admin_set_import_source_active(uuid, boolean)',
    'admin_set_import_source_auto_publish(uuid, boolean)',
    'admin_delete_import_source(uuid)',
    'admin_publish_imported_job(uuid)',
    'admin_reject_imported_job(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Claims: two runs never read the same source or the same post
-- ---------------------------------------------------------------------------
-- The sources that are due, each handed to one run. Stamping last_run_at here
-- (not after the fetch) is what keeps an overlapping run off the same source.
create or replace function public.claim_import_sources(p_limit int default 20)
returns setof public.import_sources
language sql
security definer
set search_path = public
as $$
  with due as (
    select s.id
      from public.import_sources s
     where s.is_active
       and (s.last_run_at is null
            or s.last_run_at <= now() - make_interval(mins => s.interval_minutes))
     order by s.last_run_at nulls first
     limit greatest(1, least(100, coalesce(p_limit, 20)))
       for update skip locked
  )
  update public.import_sources s
     set last_run_at = now()
    from due
   where s.id = due.id
  returning s.*;
$$;

-- The next unread posts, each handed to one reader. A claim lapses after five
-- minutes, so a post a crashed run was holding is read by a later one.
create or replace function public.claim_import_posts(p_limit int default 1)
returns table (
  post_id     uuid,
  source_kind text,
  text_hash   text,
  raw_text    text,
  attempts    int
)
language sql
security definer
set search_path = public
as $$
  with picked as (
    select p.id
      from public.imported_posts p
     where p.status = 'new'
       and (p.claimed_at is null or p.claimed_at < now() - interval '5 minutes')
     order by p.created_at
     limit greatest(1, least(50, coalesce(p_limit, 1)))
       for update skip locked
  )
  update public.imported_posts p
     set claimed_at = now()
    from picked, public.import_sources s
   where p.id = picked.id
     and s.id = p.source_id
  returning p.id, s.kind, p.text_hash, p.raw_text, p.attempts;
$$;

revoke all on function public.claim_import_sources(int) from public, anon, authenticated;
revoke all on function public.claim_import_posts(int) from public, anon, authenticated;
grant execute on function public.claim_import_sources(int) to service_role;
grant execute on function public.claim_import_posts(int) to service_role;

-- ---------------------------------------------------------------------------
-- 8. The schedule, where pg_cron exists (the self-hosted stack and Supabase;
--    not the CI Postgres)
-- ---------------------------------------------------------------------------
-- One call to the edge function. It does nothing while no source is active
-- and no post is waiting, or while the deploy has not written a URL. The URL
-- is `job_import_url` in private.app_secrets when set, else the function next
-- to telegram-channel-post, whose URL the deploy already writes.
create or replace function public.kick_job_import()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url    text;
  v_secret text;
begin
  if not exists (select 1 from public.import_sources where is_active)
     and not exists (select 1 from public.imported_posts where status = 'new') then
    return null;
  end if;
  select nullif(value, '') into v_url
    from private.app_secrets where name = 'job_import_url';
  if v_url is null then
    select regexp_replace(value, '/[^/]+/?$', '/job-import') into v_url
      from private.app_secrets
     where name = 'telegram_channel_post_url' and coalesce(value, '') <> '';
  end if;
  if v_url is null then return null; end if;
  select coalesce(value, '') into v_secret
    from private.app_secrets where name = 'edge_shared_secret';
  -- A run works for up to 50 s; pg_net's default would hang up after 5.
  return net.http_post(
    url     := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-edge-secret', coalesce(v_secret, '')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end;
$$;

revoke all on function public.kick_job_import() from public, anon, authenticated;

-- Every two minutes: one run of the edge function works for under a minute
-- (the edge runtime stops a worker at 60 s), so the import is many short runs
-- rather than one long one.
do $do$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
    exception when others then
      raise notice 'pg_cron not available (%), import not scheduled', sqlerrm;
    end;
  end if;

  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'yolla-job-import', '*/2 * * * *',
      $job$ select public.kick_job_import(); $job$
    );

    -- Posts that became nothing are only kept long enough to explain a day's
    -- numbers; the ones behind a vacancy stay.
    perform cron.schedule(
      'yolla-job-import-prune', '40 21 * * *',
      $job$
        delete from public.imported_posts
         where created_at < now() - interval '14 days'
           and status in ('not_vacancy', 'duplicate', 'failed', 'rejected');
      $job$
    );
  end if;
end
$do$;
