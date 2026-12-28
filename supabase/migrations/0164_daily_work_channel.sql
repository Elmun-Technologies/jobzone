-- A Telegram channel for daily work, and adverts that end with their day.
--
-- 1. telegram_channels.daily: the channel gets every open vacancy paid by the
--    day or the shift, of all trades, in all Uzbekistan or in one region. The
--    admin picks it as "Kunlik ishlar" where a trade is picked. Delivery is
--    0161's: what is open and was not posted there yet is owed to it.
-- 2. "Ertaga, 24-dekabr kuni 2 ishchi kerak" stayed open for 30 days. The
--    import now reads the last day of work (last_day) and the vacancy expires
--    when that day ends in Tashkent; one that is already over is refused.
--    The next day's advert with the same phone and role is a new vacancy.
-- 3. The same for the imported vacancies already open. Undo:
--      update public.jobs set expires_at = created_at + interval '30 days'
--       where source_name is not null and status = 'open'
--         and expires_at < created_at + interval '29 days';

-- ── 1. The channel ──────────────────────────────────────────────────────────
alter table public.telegram_channels
  add column daily boolean not null default false,
  add constraint telegram_channels_daily_check check (not daily or category_id is null);

-- A daily channel has no trade, like the main and the region channels, so
-- their one-of-each rules skip it; it has its own.
drop index public.telegram_channels_main_unique_idx;
create unique index telegram_channels_main_unique_idx
  on public.telegram_channels ((true))
  where category_id is null and region is null and not pending and not daily;
drop index public.telegram_channels_region_unique_idx;
create unique index telegram_channels_region_unique_idx
  on public.telegram_channels (region)
  where category_id is null and region is not null and not pending and not daily;
create unique index telegram_channels_daily_unique_idx
  on public.telegram_channels ((coalesce(region, '')))
  where daily;

-- 0108's, with the new kind. The signature changes, so the old one goes.
drop function public.admin_upsert_telegram_channel(uuid, uuid, text, text, text, boolean, text);
create or replace function public.admin_upsert_telegram_channel(
  p_id          uuid default null,
  p_category_id uuid default null,
  p_region      text default null,
  p_chat_id     text default null,
  p_title       text default null,
  p_is_active   boolean default true,
  p_lang        text default 'uz',
  p_daily       boolean default false
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id     uuid;
  v_region text := nullif(btrim(coalesce(p_region, '')), '');
  v_chat   text := nullif(btrim(coalesce(p_chat_id, '')), '');
  v_title  text := nullif(btrim(coalesce(p_title, '')), '');
  v_lang   text := coalesce(nullif(btrim(coalesce(p_lang, '')), ''), 'uz');
  v_daily  boolean := coalesce(p_daily, false);
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if v_chat is null then raise exception 'chat_id is required'; end if;
  if v_lang not in ('uz', 'ru') then raise exception 'lang must be uz or ru'; end if;
  if v_daily and p_category_id is not null then
    raise exception 'a daily-work channel carries every trade';
  end if;

  if p_id is null then
    insert into public.telegram_channels
      (category_id, region, chat_id, title, is_active, lang, pending, daily)
    values
      (p_category_id, v_region, v_chat, v_title, coalesce(p_is_active, true), v_lang, false, v_daily)
    returning id into v_id;
    perform public.admin_audit(
      'telegram_channel.create', 'telegram_channel', v_id::text,
      jsonb_build_object('category_id', p_category_id, 'region', v_region,
                         'chat_id', v_chat, 'lang', v_lang, 'daily', v_daily)
    );
  else
    update public.telegram_channels
       set category_id = p_category_id,
           region      = v_region,
           chat_id     = v_chat,
           title       = coalesce(v_title, title),
           is_active   = coalesce(p_is_active, true),
           lang        = v_lang,
           pending     = false,
           daily       = v_daily
     where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'channel not found'; end if;
    perform public.admin_audit(
      'telegram_channel.update', 'telegram_channel', v_id::text,
      jsonb_build_object('category_id', p_category_id, 'region', v_region,
                         'chat_id', v_chat, 'lang', v_lang, 'daily', v_daily)
    );
  end if;

  return v_id;
end;
$$;
revoke all on function public.admin_upsert_telegram_channel(uuid, uuid, text, text, text, boolean, text, boolean)
  from public, anon;
grant execute on function public.admin_upsert_telegram_channel(uuid, uuid, text, text, text, boolean, text, boolean)
  to authenticated;

-- 0161's two, with the new kind.
create or replace function public._channel_queue(p_chat text)
returns table (job_id uuid, opened_at timestamptz, attempts int)
language sql stable as $$
  select j.id, coalesce(j.first_published_at, j.posted_at, j.created_at), coalesce(p.attempts, 0)
    from public.jobs j
    join public.companies co on co.id = j.company_id and co.blocked_at is null
    left join public.telegram_channel_posts p on p.chat_id = p_chat and p.job_id = j.id
   where j.status = 'open'
     and j.blocked_at is null
     and (j.expires_at is null or j.expires_at > now())
     and (p.job_id is null
          or (p.sent_at is null and p.attempts < 3
              and (p.claimed_at is null or p.claimed_at < now() - interval '5 minutes')))
     and exists (
       select 1 from public.telegram_channels c
        where c.chat_id = p_chat and c.is_active and not c.pending
          and (c.category_id is null or c.category_id = j.category_id)
          and (c.region is null or c.region = j.region)
          and (not c.daily or j.salary_period in ('day', 'shift'))
          and not (c.category_id is not null and c.region is null and exists (
                select 1 from public.telegram_channels x
                 where x.is_active and not x.pending
                   and x.category_id = j.category_id and x.region = j.region)))
$$;
revoke all on function public._channel_queue(text) from public, anon, authenticated;

create or replace function public._live_channel_chats()
returns table (chat_id text, is_main boolean, lang text)
language sql stable as $$
  select c.chat_id,
         bool_or(c.category_id is null and c.region is null and not c.daily),
         (array_agg(c.lang order by c.created_at))[1]
    from public.telegram_channels c
   where c.is_active and not c.pending
   group by c.chat_id
$$;
revoke all on function public._live_channel_chats() from public, anon, authenticated;

-- ── 2. The last day of work ─────────────────────────────────────────────────
-- 0124's, plus when the advert was posted: "ertaga" is the day after that.
drop function public.claim_import_posts(int);
create function public.claim_import_posts(p_limit int default 1)
returns table (
  post_id     uuid,
  source_kind text,
  text_hash   text,
  raw_text    text,
  attempts    int,
  posted_at   timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  update public.imported_posts p
     set status = 'rejected',
         reason = 'stale: posted more than '
                  || extract(day from public.import_post_max_age())::int || ' days ago',
         processed_at = now()
   where p.status = 'new'
     and p.posted_at is not null
     and p.posted_at < now() - public.import_post_max_age();

  return query
  with picked as (
    select p.id
      from public.imported_posts p
     where p.status = 'new'
       and (p.claimed_at is null or p.claimed_at < now() - interval '5 minutes')
     order by coalesce(p.posted_at, p.created_at) desc
     limit greatest(1, least(50, coalesce(p_limit, 1)))
       for update skip locked
  )
  update public.imported_posts p
     set claimed_at = now()
    from picked, public.import_sources s
   where p.id = picked.id
     and s.id = p.source_id
  returning p.id, s.kind, p.text_hash, p.raw_text, p.attempts, p.posted_at;
end;
$$;
revoke all on function public.claim_import_posts(int) from public, anon, authenticated;
grant execute on function public.claim_import_posts(int) to service_role;

-- 0162's, with last_day.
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
  v_last_day    date;
  v_until       timestamptz;  -- the end of the last day of work, when it is stated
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

  -- Work on a stated day is over when that day is (0164). Read before the
  -- employer's row is made, as above. A date nobody could mean is no date.
  begin
    v_last_day := nullif(btrim(coalesce(p_vacancy->>'last_day', '')), '')::date;
  exception when others then
    v_last_day := null;
  end;
  v_until := (v_last_day + 1)::timestamp at time zone 'Asia/Tashkent';
  if v_until <= now() then
    perform public.import_reject_post(p_post_id, 'stale: the work day has passed');
    return null;
  end if;
  if v_until > now() + interval '30 days' then v_until := null; end if;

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
     -- Tomorrow's work is not a repost of today's, and an expired advert
     -- does not stand for a new one (0164).
     and (expires_at is null or expires_at > now())
     and (v_until is null or expires_at = v_until)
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
       and (j.expires_at is null or j.expires_at > now())
       and (v_until is null or j.expires_at = v_until)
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
    coalesce(v_until, now() + interval '30 days'),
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

-- ── 3. The ones already open ────────────────────────────────────────────────
-- Only what an advert says outright: "Ish kuni: 24-dekabr", "Ertaga,
-- 24-dekabr", "Ertaga 2 ta ishchi kerak", or that its places are taken.
create function private.expire_dated_imports() returns int
language plpgsql security definer set search_path = pg_catalog as $$
declare v_n int;
begin
  with ad as (
    select j.id, j.created_at, j.expires_at,
           translate(lower(concat_ws(' ', j.description, j.requirements)), 'ʻʼ‘’`', '''''''''''') as t
      from public.jobs j
     where j.source_name is not null and j.status = 'open'
  ), said as (
    select ad.*,
           regexp_match(t, '(?:ish kuni: *|(?:ertaga|bugun),? *)([0-9]{1,2})[- ]?(dekabr|yanvar)(?!dan)') as d,
           (regexp_match(t, '(?:ish kuni: *|^|[.!] *)(ertaga|bugun)(?: *[.,]| +[0-9]+ *(?:ta|nafar) )'))[1] as rel,
           t ~ '(vakansiya|e''lon|joylar|holat:) *to''ldi|bo''sh joy: *0 ' as filled
      from ad
  ), day as (
    select s.id, s.expires_at,
           case when s.filled then now()
                else ((case
                  when s.d is not null and s.d[1]::int between 1 and 31 then
                    make_date(extract(year from s.created_at)::int
                                + case when s.d[2] = 'yanvar' and extract(month from s.created_at) = 12 then 1 else 0 end,
                              case s.d[2] when 'dekabr' then 12 else 1 end, s.d[1]::int)
                  else (coalesce((select min(p.posted_at) from public.imported_posts p where s.id = any (p.job_ids)),
                                 s.created_at) at time zone 'Asia/Tashkent')::date
                       + case s.rel when 'ertaga' then 1 else 0 end
                end) + 1)::timestamp at time zone 'Asia/Tashkent' end as until
      from said s
     where s.filled or s.d is not null or s.rel is not null
  )
  update public.jobs j set expires_at = day.until
    from day
   where j.id = day.id and (j.expires_at is null or j.expires_at > day.until);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function private.expire_dated_imports() from public, anon, authenticated;
select private.expire_dated_imports();
