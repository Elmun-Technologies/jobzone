-- ---------------------------------------------------------------------------
-- 0162_no_pay_vacancies.sql
--
-- The platform does not list a vacancy whose pay is unknown ("kelishilgan",
-- no figure).
-- 1. The open ones are closed. Nothing is deleted, and nobody is messaged.
-- 2. The import rejects an advert that states no pay (reason `no_pay`), and an
--    imported draft without one cannot be published.
-- An employer's own posting and editing are not touched.
--
-- Undo of 1, in one transaction. Without the trigger switch every reopened
-- vacancy would be sent to the Telegram channels as a new one:
--
--   begin;
--   alter table public.jobs disable trigger trg_telegram_channel_dispatch;
--   update public.jobs set status = 'open'
--    where status = 'closed' and id in (select job_id from private.no_pay_closed);
--   alter table public.jobs enable trigger trg_telegram_channel_dispatch;
--   delete from private.no_pay_closed;
--   commit;
-- ---------------------------------------------------------------------------

-- ── 1. The open ones ────────────────────────────────────────────────────────

create table private.no_pay_closed (
  job_id     uuid primary key references public.jobs(id) on delete cascade,
  closed_at  timestamptz not null default now()
);
alter table private.no_pay_closed enable row level security;
revoke all on private.no_pay_closed from public, anon, authenticated;

-- "No pay" as in job_pay_estimates (0160). A close normally tells every
-- waiting applicant "Vakansiya yopildi" (0078: in-app, Telegram, push, email).
-- The employer decided nothing here, so that trigger is off for this one
-- update; the switch lives and dies with the transaction.
create function private.close_no_pay_jobs() returns int
language plpgsql set search_path = pg_catalog as $$
declare v_n int;
begin
  alter table public.jobs disable trigger trg_notify_applicants_job_closed;
  with closed as (
    update public.jobs set status = 'closed'
     where status = 'open'
       and coalesce(salary_min, 0) = 0 and coalesce(salary_max, 0) = 0
    returning id
  )
  insert into private.no_pay_closed (job_id) select id from closed
  on conflict (job_id) do update set closed_at = excluded.closed_at;
  get diagnostics v_n = row_count;
  alter table public.jobs enable trigger trg_notify_applicants_job_closed;
  return v_n;
end $$;
revoke all on function private.close_no_pay_jobs() from public, anon, authenticated;

select private.close_no_pay_jobs();

-- ── 2. The import ───────────────────────────────────────────────────────────

create or replace function public.admin_publish_imported_job(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if exists (select 1 from public.jobs
              where id = p_job_id and source_url is not null and status = 'draft'
                and coalesce(salary_min, 0) = 0 and coalesce(salary_max, 0) = 0) then
    raise exception 'no_pay';
  end if;
  update public.jobs
     set status = 'open', posted_at = now()
   where id = p_job_id and source_url is not null and status = 'draft';
  if not found then raise exception 'not an imported draft'; end if;
  perform public.admin_audit('imported_job.publish', 'job', p_job_id::text, '{}'::jsonb);
end;
$$;

-- 0141's body with the no-pay rule, and a no-pay draft no longer counts as the
-- same vacancy as an advert that states one (closed rows never did).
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
  v_claim_key   text;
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
  v_review boolean := false;
  v_url         text;
  v_digits      text;
  v_title_key   text;
  v_desc        text := left(nullif(btrim(coalesce(p_vacancy->>'description', '')), ''), 5000);
  v_reqs        text := left(nullif(btrim(coalesce(p_vacancy->>'requirements', '')), ''), 3000);
  v_signals     text[] := '{}';
  v_label       text;
  v_country     text := lower(nullif(btrim(coalesce(p_vacancy->>'country', '')), ''));
  v_named       text := nullif(btrim(coalesce(p_vacancy->>'company_name', '')), '');
  v_place_region text;
  v_lat         double precision;
  v_lng         double precision;
begin
  select * into v_post from public.imported_posts where id = p_post_id for update;
  if not found then raise exception 'post not found'; end if;
  select * into v_source from public.import_sources where id = v_post.source_id;
  if v_title is null then raise exception 'title is required'; end if;

  perform set_config('app.importing', '1', true);

  -- Never publish an unknown rate as a monthly salary, and never
  -- reinterpret a foreign currency as UZS.
  if v_period not in ('hour','day','week','month','year','shift','task')
     or v_currency not in ('UZS','USD') then
    perform public.import_reject_post(p_post_id,'invalid_pay_unit');
    perform set_config('app.importing','',true);
    return null;
  end if;

  begin
    v_min := nullif((p_vacancy->>'salary_min')::numeric, 0);
    v_max := nullif((p_vacancy->>'salary_max')::numeric, 0);
  exception when invalid_text_representation or numeric_value_out_of_range then
    perform public.import_reject_post(p_post_id,'invalid_salary');
    perform set_config('app.importing','',true);
    return null;
  end;
  if v_min < 0 or v_max < 0 or greatest(v_min,v_max) > 100000000000 then
    perform public.import_reject_post(p_post_id,'invalid_salary_range');
    perform set_config('app.importing','',true);
    return null;
  end if;
  if v_min > v_max then
    v_max := null;
    v_review := true;
  end if;

  -- The source as people see it: its title, else the channel's name or the
  -- site's host (never a whole URL).
  v_label := coalesce(
    v_source.title,
    case when v_source.kind = 'telegram' then v_source.handle
         else regexp_replace(v_source.handle, '^https?://(www\.)?([^/?#]+).*$', '\2') end
  );

  -- Only work inside Uzbekistan is listed (0126).
  if v_country = 'abroad' then
    perform public.import_reject_post(p_post_id, 'abroad');
    return null;
  end if;
  -- A courier vacancy is listed only from an employer people know (0126):
  -- an unnamed "courier" can be a cover for carrying anything.
  if public.import_is_courier_role(v_title)
     and not public.import_trusted_courier_employer(v_named) then
    perform public.import_reject_post(p_post_id, 'courier: unknown employer');
    return null;
  end if;
  -- No figure, no listing (0162). Before the employer's row is made, so a
  -- refused advert leaves nothing behind.
  if coalesce(v_min, 0) = 0 and coalesce(v_max, 0) = 0 then
    perform public.import_reject_post(p_post_id, 'no_pay');
    return null;
  end if;

  -- An unnamed job belongs to its source, never to a similarly named
  -- employer. Keep 0126's visible source label and contact information.
  v_key := coalesce(public.import_company_key(v_company), 'source:' || v_source.id::text);
  v_claim_key := public.claim_name_key(v_company);
  if v_claim_key is not null then
    -- Share the lock with review_company_claim so an import cannot recreate
    -- the employer while a manager is assigning the existing company.
    perform pg_advisory_xact_lock(hashtextextended('claim-name:' || v_claim_key, 0));
    if exists (select 1 from public.companies c where c.import_key is not null
      and not c.import_is_source and (c.ownership_confirmed_at is not null or c.owner_id is not null)
      and public.claim_name_key(c.name)=v_claim_key) then
      perform public.import_reject_post(p_post_id,'company managed by owner');
      return null;
    end if;
  end if;
  v_company := coalesce(v_company, v_label);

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
  -- The town the advert names gives the region when the model left it out,
  -- and a point near its centre (0126).
  select pl.region, pl.lat, pl.lng
    into v_place_region, v_lat, v_lng
    from public.uz_place_lookup(v_city, v_district) pl;
  v_region := coalesce(v_region, v_place_region, v_source.default_region);
  if v_place_region is distinct from v_region then
    v_lat := null;
    v_lng := null;
  end if;

  if v_job_type is not null and v_job_type not in
     ('full_time','part_time','contract','internship','temporary','rotational') then
    v_job_type := null;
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
     and (coalesce(salary_min, 0) <> 0 or coalesce(salary_max, 0) <> 0)
     and salary_period = v_period and currency = v_currency
     and (region is null or v_region is null or region=v_region or nullif(p_vacancy->>'region','') is null and v_city is null)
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

  -- An advert with no phone, no contact and no page of its own, reposted by
  -- another channel under the channel's own name: the same role, place and
  -- pay within two weeks is the same vacancy (0126).
  if length(coalesce(v_digits, '')) < 7 and v_contact is null and v_url is null then
    select j.id into v_job_id
      from public.jobs j
     where j.source_name is not null
       and j.status <> 'closed'
       and j.created_at > now() - interval '14 days'
       and regexp_replace(lower(j.title), '[[:space:][:punct:]]+', ' ', 'g') = v_title_key
       and j.region is not distinct from v_region
       and j.salary_period = v_period and j.currency = v_currency
       and j.salary_min is not distinct from v_min
       and j.salary_max is not distinct from v_max
       and coalesce(j.contact_phone, '') = ''
       and j.source_contact is null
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
  end if;

  -- An advert that asks the applicant for money, keeps a passport or promises
  -- an impossible wage is not listed at all (0126; it used to wait for an
  -- admin as a draft).
  v_signals := public.job_scam_signals(
      concat_ws(' ', v_title, v_desc, v_reqs),
      greatest(coalesce(v_min, 0), coalesce(v_max, 0)),
      v_currency,
      v_period
    );

  if cardinality(v_signals) > 0 then
    perform public.import_reject_post(p_post_id, 'scam: ' || array_to_string(v_signals, ', '));
    return null;
  end if;
  v_publish := v_source.auto_publish and not v_review;

  insert into public.jobs (
    company_id, title, description, requirements, category_id, job_type,
    city, region, district, country, salary_min, salary_max, currency,
    salary_period, contact_phone, show_phone_on_listing,
    source_name, source_url, source_contact, import_fingerprint,
    status, posted_at, expires_at, lat, lng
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
    now() + interval '30 days',
    v_lat + public.import_jitter(v_fingerprint, 1),
    v_lng + public.import_jitter(v_fingerprint, 2)
  )
  returning id into v_job_id;

  update public.imported_posts
     set status = 'imported',
         job_ids = array_append(job_ids, v_job_id),
         reason = case when v_review then 'review_pay_range' when cardinality(v_signals) > 0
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
