-- Ownership of imported companies. This is separate from the optional
-- legal-entity badge. Only a reviewed claim can assign an imported identity.
create table public.company_claims (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  position_title text not null check (length(position_title) between 2 and 100),
  contact text not null check (length(contact) between 5 and 160),
  evidence text not null check (length(evidence) between 10 and 1500),
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','cancelled','superseded')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  review_note text check (length(review_note) between 5 and 1000)
);
-- No direct API access, including to the evidence or the reviewer's notes.
alter table public.company_claims enable row level security;
revoke all on public.company_claims from public, anon, authenticated;
create unique index company_claims_pending_user on public.company_claims(applicant_id)
  where status = 'pending';
create unique index company_claims_approved on public.company_claims(company_id)
  where status = 'approved';
create index company_claims_applicant on public.company_claims(applicant_id,created_at desc);
create index company_claims_queue on public.company_claims(status,created_at,id);
create index company_claims_company on public.company_claims(company_id);

-- Old imports sometimes used the source label as an employer. Err on the
-- side of not offering those cards for ownership. Record provenance explicitly
-- on new imports, even if the source is renamed or deleted afterwards.
alter table public.companies
  add column import_is_source boolean not null default false,
  add column ownership_confirmed_at timestamptz;

update public.companies c set import_is_source = true
where c.import_key is not null and (
  c.import_key like 'source:%'
  or exists (select 1 from public.jobs j where j.company_id = c.id
             and public.import_company_key(j.source_name) = c.import_key)
  or exists (select 1 from public.import_sources s
             where public.import_company_key(coalesce(s.title, case when s.kind='telegram'
               then s.handle else regexp_replace(s.handle,'^https?://(www\.)?([^/?#]+).*$', '\2') end)) = c.import_key)
);

-- Retain the original IDs, links and jobs of old channel cards, but free
-- their name keys for actual employers. An old card can span several sources.
update public.companies set import_key = 'source:legacy:' || id::text
where import_is_source and import_key not like 'source:%' and owner_id is null;

-- Keep each named employer's importer key intact. Match names with either leading or trailing
-- legal form, even on C-locale installations with ASCII-only lower().
create function public.claim_name_key(p_name text)
returns text language sql immutable set search_path = pg_catalog, public as $$
  select public.import_company_key(regexp_replace(
    translate(lower(btrim(p_name)),
      'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯЎҚҒҲ',
      'абвгдеёжзийклмнопрстуфхцчшщъыьэюяўқғҳ'),
    '[[:space:]]+(ooo|mchj|xk|ao|ltd|llc|ооо|чп|ип|ао|мчж)$', ''))
$$;
create index companies_claim_name_idx on public.companies(public.claim_name_key(name))
  where import_key is not null and not import_is_source;

create function public.is_company_claimable(p_company_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (
    select 1 from public.companies c where c.id = p_company_id
      and c.import_key is not null and c.import_key not like 'source:%'
      and not c.import_is_source and c.owner_id is null
      and c.ownership_confirmed_at is null and c.blocked_at is null
      and public.claim_name_key(c.name) is not null
      -- Legacy imports may differ only by a trailing legal suffix.
      and not exists (
        select 1 from public.companies other
        where other.import_key is not null and not other.import_is_source
          and (other.ownership_confirmed_at is not null or other.owner_id is not null)
          and public.claim_name_key(other.name) = public.claim_name_key(c.name)
      )
  )
$$;
revoke all on function public.is_company_claimable(uuid) from public;
grant execute on function public.is_company_claimable(uuid) to anon, authenticated;

-- Lock the name during creation/renaming and during future imports. Changing
-- an unrelated company name must not bypass review. Preserve the existing
-- owner FK's ON DELETE SET NULL behavior without reopening a claimed profile.
create function public.guard_company_claims()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  k text := public.claim_name_key(new.name);
  taken boolean;
begin
  if tg_op = 'INSERT' then
    new.import_is_source := coalesce(new.import_key like 'source:%',false);
    new.ownership_confirmed_at := null;
  else
    new.import_is_source := old.import_is_source;
    new.ownership_confirmed_at := old.ownership_confirmed_at;
    if old.import_key is not null and new.owner_id is distinct from old.owner_id
       and new.owner_id is not null then
      if old.owner_id is not null or not exists (
        select 1 from public.company_claims q where q.company_id = old.id
          and q.applicant_id = new.owner_id and q.status = 'approved'
      ) then raise exception 'company_claim_required'; end if;
      new.ownership_confirmed_at := now();
      return new;
    end if;
    if old.ownership_confirmed_at is not null and
       k is distinct from public.claim_name_key(old.name) then
      raise exception 'company_claim_required';
    end if;
    if new.name is not distinct from old.name then return new; end if;
  end if;
  if new.owner_id is null then return new; end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('claim-user:' || new.owner_id, 0));
    if exists (select 1 from public.company_claims q where q.applicant_id=new.owner_id
               and q.status='pending') then raise exception 'claim_pending'; end if;
  end if;
  if k is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('claim-name:' || k, 0));
  select (c.owner_id is not null or c.ownership_confirmed_at is not null) into taken
    from public.companies c where c.id <> new.id and c.import_key is not null
      and not c.import_is_source and public.claim_name_key(c.name) = k
    order by 1 desc limit 1;
  if found then
    if taken then raise exception 'company_already_owned'; end if;
    raise exception 'company_claim_required';
  end if;
  return new;
end $$;
revoke all on function public.guard_company_claims() from public, anon, authenticated;
-- Run after trg_guard_company_import_key.
create trigger trg_validate_company_claims before insert or update on public.companies
  for each row execute function public.guard_company_claims();

-- Preserve 0126's parsing, moderation and duplicate rules. Only the employer
-- resolution below changes. Never post on a confirmed owner's behalf.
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
  if cardinality(v_signals) > 0 then
    perform public.import_reject_post(p_post_id, 'scam: ' || array_to_string(v_signals, ', '));
    return null;
  end if;
  v_publish := v_source.auto_publish;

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

create function public.find_claim_companies(p_name text default null, p_company_id uuid default null)
returns table (id uuid, name text, slug text, headquarters text, website text,
               claimable boolean, exact_match boolean)
language sql stable security definer set search_path = pg_catalog, public as $$
  with needle as (select public.claim_name_key(left(p_name, 256)) as k)
  select c.id, c.name, c.slug, c.headquarters, c.website,
         public.is_company_claimable(c.id),
         p_company_id is not null or public.claim_name_key(c.name) = n.k
    from public.companies c cross join needle n
   where auth.uid() is not null and c.import_key is not null
     and c.import_key not like 'source:%' and not c.import_is_source and c.blocked_at is null
     and public.claim_name_key(c.name) is not null
     and case when p_company_id is not null then c.id = p_company_id
              else public.claim_name_key(c.name) = n.k or
                (length(n.k) >= 3 and strpos(public.claim_name_key(c.name),n.k)>0) end
   order by 7 desc, 6 asc, c.name, c.id limit 10
$$;

create function public.request_company_claim(
  p_company_id uuid,p_position text,p_contact text,p_evidence text
) returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  u uuid := auth.uid();
  qid uuid;
begin
  if u is null or not exists (select 1 from public.profiles where id=u and suspended_at is null)
    then raise exception 'forbidden'; end if;
  p_position := btrim(coalesce(p_position,''), E' \t\n\r');
  p_contact := btrim(coalesce(p_contact,''), E' \t\n\r');
  p_evidence := btrim(coalesce(p_evidence,''), E' \t\n\r');
  if length(p_position) not between 2 and 100 or length(p_contact) not between 5 and 160
     or length(p_evidence) not between 10 and 1500 then raise exception 'invalid_claim'; end if;

  perform pg_advisory_xact_lock(hashtextextended('claim-user:' || u, 0));
  if exists (select 1 from public.companies where owner_id=u) then
    raise exception 'already_employer';
  end if;
  if exists (select 1 from public.company_claims where applicant_id=u and status='pending') then
    raise exception 'claim_pending';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('claim-name:' || public.claim_name_key(c.name),0))
    from public.companies c where c.id=p_company_id;
  perform 1 from public.companies where id=p_company_id for update;
  if not public.is_company_claimable(p_company_id) then raise exception 'company_unavailable'; end if;
  insert into public.company_claims(company_id,applicant_id,position_title,contact,evidence)
    values (p_company_id,u,p_position,p_contact,p_evidence) returning id into qid;
  return qid;
end $$;

create function public.my_company_claims()
returns table(id uuid,company_id uuid,company_name text,status text,
              created_at timestamptz,reviewed_at timestamptz,reason text)
language sql stable security definer set search_path = pg_catalog, public as $$
  select q.id,q.company_id,c.name,q.status,q.created_at,q.reviewed_at,
         case when q.status='rejected' then q.review_note end
    from public.company_claims q join public.companies c on c.id=q.company_id
   where q.applicant_id=auth.uid()
   order by (q.status='pending') desc, q.created_at desc,q.id desc limit 20
$$;

create function public.cancel_company_claim(p_claim_id uuid)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  update public.company_claims set status='cancelled'
    where id=p_claim_id and applicant_id=auth.uid() and status='pending';
  if not found then raise exception 'claim_not_pending'; end if;
end $$;

create function public.admin_company_claims(p_status text default 'pending', p_offset integer default 0)
returns table(id uuid,company_id uuid,company_name text,company_slug text,applicant_id uuid,
  applicant_name text,position_title text,contact text,evidence text,status text,
  created_at timestamptz,reviewed_at timestamptz,reviewed_by uuid,review_note text)
language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if not public.is_admin() or not exists (
    select 1 from public.profiles p where p.id=auth.uid() and p.suspended_at is null
  ) then raise exception 'forbidden'; end if;
  if p_status is null or p_status not in ('pending','approved','rejected','cancelled','superseded')
    then raise exception 'invalid_status'; end if;
  return query select q.id,c.id,c.name,c.slug,q.applicant_id,p.full_name,q.position_title,
      q.contact,q.evidence,q.status,q.created_at,q.reviewed_at,q.reviewed_by,q.review_note
    from public.company_claims q join public.companies c on c.id=q.company_id
      join public.profiles p on p.id=q.applicant_id
    where q.status=p_status
    order by case when p_status='pending' then q.created_at end asc,
      coalesce(q.reviewed_at,q.created_at) desc,q.id
    limit 50 offset greatest(p_offset,0);
end $$;

create function public.review_company_claim(p_claim_id uuid, p_approve boolean, p_note text)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  actor uuid := auth.uid();
  req public.company_claims%rowtype;
  k text;
  decision text := case when p_approve then 'approved' else 'rejected' end;
begin
  if not public.is_admin() or not exists (
    select 1 from public.profiles p where p.id=actor and p.suspended_at is null
  ) then raise exception 'forbidden'; end if;
  p_note := btrim(coalesce(p_note,''), E' \t\n\r');
  if p_approve is null or length(p_note) not between 5 and 1000 then
    raise exception 'invalid_review';
  end if;
  select * into req from public.company_claims where id=p_claim_id and status='pending';
  if not found then raise exception 'claim_not_pending'; end if;
  if actor=req.applicant_id then raise exception 'self_review'; end if;

  -- Serialize competing reviews before locking individual requests. Otherwise
  -- two approvals could each lock a claim the other needs to supersede.
  perform pg_advisory_xact_lock(hashtextextended('claim-user:' || req.applicant_id,0));
  select public.claim_name_key(c.name) into k from public.companies c where c.id=req.company_id;
  perform pg_advisory_xact_lock(hashtextextended('claim-name:' || k,0));
  perform 1 from public.companies where id=req.company_id for update;
  perform 1 from public.company_claims where id=req.id and status='pending' for update;
  if not found then raise exception 'claim_not_pending'; end if;
  if p_approve then
    if not public.is_company_claimable(req.company_id) then raise exception 'company_unavailable'; end if;
    if exists (select 1 from public.companies where owner_id=req.applicant_id)
      then raise exception 'already_employer'; end if;
    update public.profiles set role='employer', onboarding_complete=true
      where id=req.applicant_id and suspended_at is null;
    if not found then raise exception 'company_unavailable'; end if;
  end if;

  update public.company_claims set status=decision,reviewed_at=now(),reviewed_by=actor,review_note=p_note
    where id=req.id;
  if p_approve then
    update public.companies set owner_id=req.applicant_id
      where id=req.company_id and owner_id is null and blocked_at is null;
    if not found then raise exception 'company_unavailable'; end if;
    update public.company_claims q set status='superseded',reviewed_at=now(),reviewed_by=actor
      from public.companies c where q.company_id=c.id and q.status='pending'
        and c.import_key is not null and not c.import_is_source and public.claim_name_key(c.name)=k;
  end if;

  perform public.admin_audit('company_claim.' || decision,'company_claim',req.id::text,
      jsonb_build_object('company_id',req.company_id,'applicant_id',req.applicant_id));
  -- Push payloads must never contain contacts, proof or review notes.
  insert into public.notifications(recipient_id,type,title,body,data)
  select p.id,'system',
    case p.preferred_locale when 'ru' then 'Права на компанию'
         when 'en' then 'Company ownership' else 'Kompaniya egaligi' end,
    case p.preferred_locale
      when 'ru' then case when p_approve then 'Заявка одобрена. Вы можете размещать вакансии.'
                          else 'Заявка отклонена. Причина указана в заявке.' end
      when 'en' then case when p_approve then 'Request approved. You can now post jobs.'
                          else 'Request declined. Check your request for the reason.' end
      else case when p_approve then 'Arizangiz tasdiqlandi. Endi vakansiya joylashingiz mumkin.'
                else 'Arizangiz rad etildi. Sababini arizada ko‘ring.' end end,
    jsonb_build_object('company_claim_id',req.id,'status',decision)
  from public.profiles p where p.id=req.applicant_id;
end $$;

revoke all on function public.find_claim_companies(text,uuid), public.request_company_claim(uuid,text,text,text),
  public.my_company_claims(), public.cancel_company_claim(uuid), public.admin_company_claims(text,integer),
  public.review_company_claim(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.find_claim_companies(text,uuid), public.request_company_claim(uuid,text,text,text),
  public.my_company_claims(), public.cancel_company_claim(uuid), public.admin_company_claims(text,integer),
  public.review_company_claim(uuid,boolean,text) to authenticated;
