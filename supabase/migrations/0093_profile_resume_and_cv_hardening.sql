-- 0093_profile_resume_and_cv_hardening.sql
-- Profile, résumé wizard, CV sub-table RLS, and matching hardening:
--   1. Add missing `public.educations.is_current` column referenced by
--      `public.get_applicant_resume(uuid)` (0087) and the web résumé wizard
--      (both crashed at runtime with 42703 `column educations.is_current does
--      not exist`).
--   2. Close the recruiter bulk-scrape side channel on `projects`,
--      `volunteer_experiences`, and `awards`: 0087 narrowed `experiences`,
--      `educations`, `certifications`, and `profile_skills` from
--      `select own or recruiter` back to `select own`, but missed the three
--      sub-tables hardened in 0065.
--   3. Restore the `dismissed_jobs` exclusion in `public.recommended_jobs()`
--      (dropped when 0082 replaced 0052/0060), add moderation/suspension
--      guards to `public.recommended_candidates(uuid)`, and escape `%`, `_`,
--      `\` wildcards in `title_matches_positions`, `recommended_jobs`, and
--      `recommended_candidates`.
--   4. Provide an atomic, row-locked `public.save_my_resume(jsonb)` RPC so
--      profile fields and `educations`/`experiences`/`certifications`
--      reconciliations commit or roll back together in one transaction while
--      preserving mobile-managed columns (`file_path`, `grade`, etc.) on edit.

-- ---------------------------------------------------------------------------
-- 1. Missing column on public.educations
-- ---------------------------------------------------------------------------
alter table public.educations
  add column if not exists is_current boolean not null default false;

-- ---------------------------------------------------------------------------
-- 2. Owner-only SELECT RLS on remaining CV sub-tables (matches 0087)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'projects', 'volunteer_experiences', 'awards'
  ] loop
    execute format('drop policy if exists "%1$s selectable by authenticated" on public.%1$I;', t);
    execute format('drop policy if exists "%1$s select own or recruiter" on public.%1$I;', t);
    execute format('drop policy if exists "%1$s select own" on public.%1$I;', t);
    execute format($f$create policy "%1$s select own" on public.%1$I
                       for select to authenticated
                       using (auth.uid() = profile_id);$f$, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Matching helpers + dismissed/moderated guards
-- ---------------------------------------------------------------------------
create or replace function public._escape_ilike(raw text)
returns text
language sql immutable set search_path = public as $$
  select regexp_replace(coalesce(raw, ''), '([%_\\])', '\\\1', 'g');
$$;

create or replace function public.title_matches_positions(
  p_title     text,
  p_headline  text,
  p_positions text[]
) returns boolean
language sql immutable set search_path = public as $$
  select
    (
      length(coalesce(btrim(p_headline), '')) >= 3
      and p_title ilike '%' || public._escape_ilike(btrim(p_headline)) || '%' escape '\'
    )
    or exists (
      select 1 from unnest(coalesce(p_positions, '{}'::text[])) pos
      where length(coalesce(btrim(pos), '')) >= 3
        and p_title ilike '%' || public._escape_ilike(btrim(pos)) || '%' escape '\'
    );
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
    select (
        public.location_match_score(
          jf.region, jf.district, jf.city,
          me.desired_region, me.desired_district, me.city
        )
      + (case when public.title_matches_positions(
                     jf.title, me.headline, me.desired_positions)
              then 3 else 0 end)
      + (case when exists (
            select 1 from public.experiences e
            where e.profile_id = me.uid
              and length(coalesce(btrim(e.title), '')) >= 3
              and jf.title ilike '%' || public._escape_ilike(btrim(e.title)) || '%' escape '\'
          ) then 2 else 0 end)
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
    and sc.score > 0
    and not exists (
      select 1 from public.applications a
      where a.job_id = jf.id and a.applicant_id = me.uid
    )
    and not exists (
      select 1 from public.dismissed_jobs d
      where d.job_id = jf.id and d.profile_id = me.uid
    )
  order by sc.score desc, jf.boost_active desc, jf.posted_at desc nulls last
  limit 30;
$$;

revoke all on function public.recommended_jobs() from anon;
grant execute on function public.recommended_jobs() to authenticated;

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
  )
  select id, full_name, headline, avatar_url, city, worker_verified, availability,
         score, (location_score > 0) as same_city,
         (headline_match or exp_match) as role_match,
         skills_matched
  from scored
  where score > 0
  order by score desc, worker_verified desc, full_name
  limit 24;
$$;

revoke all on function public.recommended_candidates(uuid) from anon;
grant execute on function public.recommended_candidates(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Atomic résumé save RPC (runs under caller's RLS + row lock)
-- ---------------------------------------------------------------------------
create or replace function public.save_my_resume(p_payload jsonb)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_uid        uuid := auth.uid();
  v_prof       public.profiles%rowtype;
  v_has_resume boolean;
  v_positions  text[];
  v_exp_level  text;
  v_pay        numeric;
  v_currency   text;
  v_languages  jsonb;
  v_region     text;
  v_district   text;
  v_city       text;
  v_keep_ids   uuid[];
  v_item       jsonb;
  v_row_id     uuid;
  v_text       text;
  v_is_current boolean;
  v_uuid_re    constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid resume payload' using errcode = '22023';
  end if;

  select * into v_prof
  from public.profiles
  where id = v_uid
  for update;

  if not found then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;

  if coalesce((p_payload->>'expect_fresh')::boolean, false) then
    v_has_resume :=
      coalesce(array_length(v_prof.desired_positions, 1), 0) > 0
      or nullif(btrim(coalesce(v_prof.headline, '')), '') is not null
      or nullif(btrim(coalesce(v_prof.summary, '')), '') is not null
      or v_prof.experience_level is not null
      or exists (select 1 from public.experiences where profile_id = v_uid)
      or exists (select 1 from public.educations where profile_id = v_uid)
      or exists (select 1 from public.certifications where profile_id = v_uid);

    if v_has_resume then
      return jsonb_build_object('conflict', true);
    end if;
  end if;

  if jsonb_typeof(p_payload->'positions') = 'array' then
    select coalesce(array_agg(pos order by first_ord), '{}'::text[])
    into v_positions
    from (
      select btrim(val) as pos, min(ord) as first_ord
      from jsonb_array_elements_text(p_payload->'positions') with ordinality as t(val, ord)
      where btrim(coalesce(val, '')) <> ''
      group by btrim(val)
      order by min(ord)
      limit 3
    ) dedup;
  else
    v_positions := '{}'::text[];
  end if;

  v_exp_level := nullif(btrim(coalesce(p_payload->>'experience_level', '')), '');
  if v_exp_level is not null
     and v_exp_level not in ('none', 'under_1', '1_3', '3_5', '5_plus') then
    raise exception 'Invalid experience_level: %', v_exp_level using errcode = '22023';
  end if;

  v_pay := null;
  if nullif(btrim(coalesce(p_payload->>'desired_pay_min', '')), '') is not null then
    v_pay := (btrim(p_payload->>'desired_pay_min'))::numeric;
    if v_pay <= 0 then
      v_pay := null;
    end if;
  end if;

  v_currency := case
    when coalesce(p_payload->>'desired_pay_currency', '') = 'USD' then 'USD'
    else 'UZS'
  end;

  v_languages := case
    when jsonb_typeof(p_payload->'languages') = 'object' then p_payload->'languages'
    else '{}'::jsonb
  end;

  v_region   := nullif(btrim(coalesce(p_payload->>'desired_region', '')), '');
  v_district := nullif(btrim(coalesce(p_payload->>'desired_district', '')), '');
  v_city     := coalesce(
    nullif(btrim(coalesce(p_payload->>'city', '')), ''),
    v_district,
    v_region
  );

  update public.profiles
  set
    full_name            = nullif(btrim(coalesce(p_payload->>'full_name', '')), ''),
    headline             = case when coalesce(array_length(v_positions, 1), 0) > 0 then v_positions[1] else null end,
    desired_positions    = case when coalesce(array_length(v_positions, 1), 0) > 0 then v_positions else null end,
    desired_region       = v_region,
    desired_district     = v_district,
    city                 = v_city,
    experience_level     = v_exp_level,
    phone                = nullif(btrim(coalesce(p_payload->>'phone', '')), ''),
    desired_pay_min      = v_pay,
    desired_pay_currency = v_currency,
    languages            = v_languages,
    summary              = nullif(btrim(coalesce(p_payload->>'summary', '')), ''),
    summary_ai_generated = coalesce((p_payload->>'summary_ai_generated')::boolean, false),
    onboarding_complete  = true
  where id = v_uid;

  -- Reconcile educations (preserves mobile-only columns such as `grade` and `description`)
  if jsonb_typeof(p_payload->'educations') = 'array' then
    select coalesce(array_agg((elem->>'id')::uuid), '{}'::uuid[])
    into v_keep_ids
    from jsonb_array_elements(p_payload->'educations') as elem
    where btrim(coalesce(elem->>'school', '')) <> ''
      and coalesce(elem->>'id', '') ~* v_uuid_re;

    delete from public.educations
    where profile_id = v_uid
      and not (id = any(v_keep_ids));

    for v_item in
      select value from jsonb_array_elements(p_payload->'educations')
    loop
      v_text := nullif(btrim(coalesce(v_item->>'school', '')), '');
      continue when v_text is null;

      v_is_current := coalesce((v_item->>'is_current')::boolean, false);
      v_row_id := case
        when coalesce(v_item->>'id', '') ~* v_uuid_re then (v_item->>'id')::uuid
        else null
      end;

      if v_row_id is not null then
        update public.educations
        set
          school     = v_text,
          degree     = nullif(btrim(coalesce(v_item->>'degree', '')), ''),
          field      = nullif(btrim(coalesce(v_item->>'field', '')), ''),
          start_date = (nullif(btrim(coalesce(v_item->>'start_date', '')), ''))::date,
          end_date   = case
            when v_is_current then null
            else (nullif(btrim(coalesce(v_item->>'end_date', '')), ''))::date
          end,
          is_current = v_is_current
        where id = v_row_id
          and profile_id = v_uid;

        if not found then
          insert into public.educations (
            profile_id, school, degree, field, start_date, end_date, is_current
          ) values (
            v_uid,
            v_text,
            nullif(btrim(coalesce(v_item->>'degree', '')), ''),
            nullif(btrim(coalesce(v_item->>'field', '')), ''),
            (nullif(btrim(coalesce(v_item->>'start_date', '')), ''))::date,
            case
              when v_is_current then null
              else (nullif(btrim(coalesce(v_item->>'end_date', '')), ''))::date
            end,
            v_is_current
          );
        end if;
      else
        insert into public.educations (
          profile_id, school, degree, field, start_date, end_date, is_current
        ) values (
          v_uid,
          v_text,
          nullif(btrim(coalesce(v_item->>'degree', '')), ''),
          nullif(btrim(coalesce(v_item->>'field', '')), ''),
          (nullif(btrim(coalesce(v_item->>'start_date', '')), ''))::date,
          case
            when v_is_current then null
            else (nullif(btrim(coalesce(v_item->>'end_date', '')), ''))::date
          end,
          v_is_current
        );
      end if;
    end loop;
  end if;

  -- Reconcile experiences (preserves mobile-only columns such as `employment_type`, `location`, `working_model`)
  if jsonb_typeof(p_payload->'experiences') = 'array' then
    select coalesce(array_agg((elem->>'id')::uuid), '{}'::uuid[])
    into v_keep_ids
    from jsonb_array_elements(p_payload->'experiences') as elem
    where btrim(coalesce(elem->>'title', '')) <> ''
      and coalesce(elem->>'id', '') ~* v_uuid_re;

    delete from public.experiences
    where profile_id = v_uid
      and not (id = any(v_keep_ids));

    for v_item in
      select value from jsonb_array_elements(p_payload->'experiences')
    loop
      v_text := nullif(btrim(coalesce(v_item->>'title', '')), '');
      continue when v_text is null;

      v_is_current := coalesce((v_item->>'is_current')::boolean, false);
      v_row_id := case
        when coalesce(v_item->>'id', '') ~* v_uuid_re then (v_item->>'id')::uuid
        else null
      end;

      if v_row_id is not null then
        update public.experiences
        set
          title        = v_text,
          company_name = nullif(btrim(coalesce(v_item->>'company_name', '')), ''),
          description  = nullif(btrim(coalesce(v_item->>'description', '')), ''),
          start_date   = (nullif(btrim(coalesce(v_item->>'start_date', '')), ''))::date,
          end_date     = case
            when v_is_current then null
            else (nullif(btrim(coalesce(v_item->>'end_date', '')), ''))::date
          end,
          is_current   = v_is_current
        where id = v_row_id
          and profile_id = v_uid;

        if not found then
          insert into public.experiences (
            profile_id, title, company_name, description, start_date, end_date, is_current
          ) values (
            v_uid,
            v_text,
            nullif(btrim(coalesce(v_item->>'company_name', '')), ''),
            nullif(btrim(coalesce(v_item->>'description', '')), ''),
            (nullif(btrim(coalesce(v_item->>'start_date', '')), ''))::date,
            case
              when v_is_current then null
              else (nullif(btrim(coalesce(v_item->>'end_date', '')), ''))::date
            end,
            v_is_current
          );
        end if;
      else
        insert into public.experiences (
          profile_id, title, company_name, description, start_date, end_date, is_current
        ) values (
          v_uid,
          v_text,
          nullif(btrim(coalesce(v_item->>'company_name', '')), ''),
          nullif(btrim(coalesce(v_item->>'description', '')), ''),
          (nullif(btrim(coalesce(v_item->>'start_date', '')), ''))::date,
          case
            when v_is_current then null
            else (nullif(btrim(coalesce(v_item->>'end_date', '')), ''))::date
          end,
          v_is_current
        );
      end if;
    end loop;
  end if;

  -- Reconcile certifications (preserves mobile-only columns such as `file_path`, `file_size`, `mime_type`, `credential_id`, `credential_url`)
  if jsonb_typeof(p_payload->'certifications') = 'array' then
    select coalesce(array_agg((elem->>'id')::uuid), '{}'::uuid[])
    into v_keep_ids
    from jsonb_array_elements(p_payload->'certifications') as elem
    where btrim(coalesce(elem->>'name', '')) <> ''
      and coalesce(elem->>'id', '') ~* v_uuid_re;

    delete from public.certifications
    where profile_id = v_uid
      and not (id = any(v_keep_ids));

    for v_item in
      select value from jsonb_array_elements(p_payload->'certifications')
    loop
      v_text := nullif(btrim(coalesce(v_item->>'name', '')), '');
      continue when v_text is null;

      v_row_id := case
        when coalesce(v_item->>'id', '') ~* v_uuid_re then (v_item->>'id')::uuid
        else null
      end;

      if v_row_id is not null then
        update public.certifications
        set
          name        = v_text,
          issuer      = nullif(btrim(coalesce(v_item->>'issuer', '')), ''),
          issued_date = (nullif(btrim(coalesce(v_item->>'issued_date', '')), ''))::date,
          expiry_date = (nullif(btrim(coalesce(v_item->>'expiry_date', '')), ''))::date
        where id = v_row_id
          and profile_id = v_uid;

        if not found then
          insert into public.certifications (
            profile_id, name, issuer, issued_date, expiry_date
          ) values (
            v_uid,
            v_text,
            nullif(btrim(coalesce(v_item->>'issuer', '')), ''),
            (nullif(btrim(coalesce(v_item->>'issued_date', '')), ''))::date,
            (nullif(btrim(coalesce(v_item->>'expiry_date', '')), ''))::date
          );
        end if;
      else
        insert into public.certifications (
          profile_id, name, issuer, issued_date, expiry_date
        ) values (
          v_uid,
          v_text,
          nullif(btrim(coalesce(v_item->>'issuer', '')), ''),
          (nullif(btrim(coalesce(v_item->>'issued_date', '')), ''))::date,
          (nullif(btrim(coalesce(v_item->>'expiry_date', '')), ''))::date
        );
      end if;
    end loop;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.save_my_resume(jsonb) from public, anon;
grant execute on function public.save_my_resume(jsonb) to authenticated;
