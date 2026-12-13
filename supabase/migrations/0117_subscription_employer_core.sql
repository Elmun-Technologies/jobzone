-- 0117_subscription_employer_core.sql
-- Four employer plan features go live (0109 only listed them):
--
--   candidate_contacts   a monthly limit on *cold* contacts: opening a new chat
--                        with a seeker who has not applied to any of the
--                        employer's vacancies. Applicants are never counted.
--                        Refused with `candidate_contact_limit`.
--   candidate_invites    a monthly limit on inviting a recommended candidate to
--                        a vacancy (invite_candidate). Refused with
--                        `candidate_invite_limit`.
--   applicant_filters    job_applicant_facets(job): per applicant, verified
--                        worker / experience / certificates — what the
--                        applicant filters work on. Refused with
--                        `entitlement_required` without the plan.
--   screening_autosort   the same function's screening score (answered
--                        questions + "yes" answers). Null without the plan.
--
-- Both limits count the calendar month in Tashkent. The free employer plan
-- gets 3 invites a month (it listed contacts but not invites; inviting was
-- free and unlimited before, so it is limited, not taken away).
--
-- Dormant while platform_settings['subscriptions'].enabled is false: no
-- limit, and the facets (with the score) go to every job owner.

-- ---------------------------------------------------------------------------
-- 0. The free plan's invites
-- ---------------------------------------------------------------------------
update public.subscription_plans
   set entitlements = entitlements || '{"candidate_invites": 3}'::jsonb,
       updated_at = now()
 where code = 'employer_free'
   and not (entitlements ? 'candidate_invites');

-- The month a limit counts, in Tashkent.
create or replace function public._plan_month_start()
returns timestamptz
language sql
stable
set search_path = public
as $$
  select (date_trunc('month', now() at time zone 'Asia/Tashkent'))
           at time zone 'Asia/Tashkent';
$$;

revoke all on function public._plan_month_start() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Logs (no client access)
-- ---------------------------------------------------------------------------
create table if not exists public.candidate_contact_log (
  employer_id   uuid not null references public.profiles(id) on delete cascade,
  candidate_id  uuid not null references public.profiles(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (employer_id, candidate_id)
);
create index if not exists candidate_contact_log_month_idx
  on public.candidate_contact_log (employer_id, created_at desc);
alter table public.candidate_contact_log enable row level security;
revoke all on public.candidate_contact_log from anon, authenticated;

create table if not exists public.candidate_invite_log (
  employer_id   uuid not null references public.profiles(id) on delete cascade,
  job_id        uuid not null references public.jobs(id) on delete cascade,
  candidate_id  uuid not null references public.profiles(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (job_id, candidate_id)
);
create index if not exists candidate_invite_log_month_idx
  on public.candidate_invite_log (employer_id, created_at desc);
alter table public.candidate_invite_log enable row level security;
revoke all on public.candidate_invite_log from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Cold contacts: counted where a direct chat is created
-- ---------------------------------------------------------------------------
-- Unchanged from 0091 except the block before the insert.
create or replace function public.get_or_create_direct_conversation(p_other uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
  v_limit int;
begin
  if v_me is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_other is null or p_other = v_me then
    raise exception 'cannot start a conversation with yourself'
      using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_other) then
    raise exception 'profile % does not exist', p_other
      using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(
    hashtext('direct_dm'),
    hashtext(least(v_me::text, p_other::text) || ':' || greatest(v_me::text, p_other::text))
  );

  select c.id into v_id
  from public.conversations c
  where c.type = 'direct'
    and exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = c.id and cp.profile_id = v_me
    )
    and exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = c.id and cp.profile_id = p_other
    )
    and (
      select count(*) from public.conversation_participants cp
      where cp.conversation_id = c.id
    ) = 2
  order by c.last_message_at desc nulls last, c.created_at asc
  limit 1;

  if v_id is not null then
    return v_id;
  end if;

  -- A new chat from an employer to a seeker who never applied to them is a
  -- cold contact: counted against the plan's monthly limit (0117).
  if (select role from public.profiles where id = v_me) = 'employer'
     and (select role from public.profiles where id = p_other) = 'job_seeker'
     and not exists (
       select 1
         from public.applications a
         join public.jobs j on j.id = a.job_id
         join public.companies c on c.id = j.company_id
        where a.applicant_id = p_other
          and (c.owner_id = v_me or j.posted_by = v_me))
  then
    v_limit := public.user_entitlement_limit(v_me, 'candidate_contacts');
    if v_limit is not null then
      perform pg_advisory_xact_lock(hashtextextended('contacts:' || v_me::text, 0));
      if (select count(*) from public.candidate_contact_log l
           where l.employer_id = v_me
             and l.created_at >= public._plan_month_start()) >= v_limit then
        raise exception using errcode = 'P0001', message = 'candidate_contact_limit',
          hint = v_limit::text;
      end if;
    end if;
    insert into public.candidate_contact_log (employer_id, candidate_id)
    values (v_me, p_other)
    on conflict (employer_id, candidate_id) do update set created_at = now();
  end if;

  insert into public.conversations (type) values ('direct') returning id into v_id;
  insert into public.conversation_participants (conversation_id, profile_id)
    values (v_id, v_me), (v_id, p_other);
  return v_id;
end;
$$;

revoke all on function public.get_or_create_direct_conversation(uuid) from public;
grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Invites: counted in invite_candidate
-- ---------------------------------------------------------------------------
-- Unchanged from 0097 except the limit before the notification.
create or replace function public.invite_candidate(
  p_job_id    uuid,
  p_candidate uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_title   text;
  v_company text;
  v_limit   int;
begin
  if v_uid is null or not public.is_job_owner(p_job_id) then
    raise exception 'not authorized';
  end if;
  if p_candidate is null or p_candidate = v_uid then
    raise exception 'cannot_invite_self';
  end if;

  select j.title, c.name
    into v_title, v_company
    from public.jobs j
    join public.companies c on c.id = j.company_id
   where j.id = p_job_id
     and j.status = 'open'
     and j.blocked_at is null
     and (j.expires_at is null or j.expires_at > now())
     and c.blocked_at is null;

  if v_title is null then
    raise exception 'job_not_open';
  end if;

  if not exists (
    select 1
      from public.profiles p
     where p.id = p_candidate
       and p.suspended_at is null
  ) then
    raise exception 'candidate_not_available';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_job_id::text || ':' || p_candidate::text, 0)
  );

  if exists (
    select 1
      from public.applications a
     where a.job_id = p_job_id
       and a.applicant_id = p_candidate
       and a.current_status <> 'withdrawn'
  ) then
    return;
  end if;

  if exists (
    select 1
      from public.notifications n
     where n.recipient_id = p_candidate
       and n.type = 'job_match'
       and n.data->>'job_id' = p_job_id::text
       and n.data->>'invited' = 'true'
  ) then
    return;
  end if;

  v_limit := public.user_entitlement_limit(v_uid, 'candidate_invites');
  if v_limit is not null then
    perform pg_advisory_xact_lock(hashtextextended('invites:' || v_uid::text, 0));
    if (select count(*) from public.candidate_invite_log l
         where l.employer_id = v_uid
           and l.created_at >= public._plan_month_start()) >= v_limit then
      raise exception using errcode = 'P0001', message = 'candidate_invite_limit',
        hint = v_limit::text;
    end if;
  end if;
  insert into public.candidate_invite_log (employer_id, job_id, candidate_id)
  values (v_uid, p_job_id, p_candidate)
  on conflict (job_id, candidate_id) do nothing;

  insert into public.notifications (recipient_id, type, title, body, data)
  values (
    p_candidate,
    'job_match',
    'Ish taklifi',
    v_company || ' sizni "' || v_title || '" lavozimiga taklif qilmoqda.',
    jsonb_build_object(
      'job_id', p_job_id,
      'invited', true,
      'company', v_company,
      'title', v_title
    )
  );
end;
$$;

revoke all on function public.invite_candidate(uuid, uuid) from public, anon;
grant execute on function public.invite_candidate(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. The employer's own numbers this month
-- ---------------------------------------------------------------------------
-- quota null = no limit.
create or replace function public.my_employer_quota()
returns table (key text, used int, quota int)
language sql
stable
security definer
set search_path = public
as $$
  select 'candidate_contacts',
         (select count(*)::int from public.candidate_contact_log l
           where l.employer_id = auth.uid() and l.created_at >= public._plan_month_start()),
         public.user_entitlement_limit(auth.uid(), 'candidate_contacts')
   where auth.uid() is not null
  union all
  select 'candidate_invites',
         (select count(*)::int from public.candidate_invite_log l
           where l.employer_id = auth.uid() and l.created_at >= public._plan_month_start()),
         public.user_entitlement_limit(auth.uid(), 'candidate_invites')
   where auth.uid() is not null;
$$;

revoke all on function public.my_employer_quota() from public, anon;
grant execute on function public.my_employer_quota() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Applicant facets for the filters and the screening sort
-- ---------------------------------------------------------------------------
-- Derived signals only (no résumé text, no contact). The job's owner only.
--   screening_score  answered screening questions + "yes" answers to yes/no
--                    questions; null without `screening_autosort`.
create or replace function public.job_applicant_facets(p_job_id uuid)
returns table (
  application_id    uuid,
  applicant_id      uuid,
  worker_verified   boolean,
  experience_count  int,
  experience_level  text,
  certificate_count int,
  screening_score   int
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_score boolean;
begin
  if v_uid is null or p_job_id is null or not public.is_job_owner(p_job_id) then
    raise exception using errcode = '42501', message = 'not authorized';
  end if;
  if not public.user_has_entitlement(v_uid, 'applicant_filters') then
    raise exception using errcode = 'P0001', message = 'entitlement_required',
      hint = 'applicant_filters';
  end if;
  v_score := public.user_has_entitlement(v_uid, 'screening_autosort');

  return query
    select a.id,
           a.applicant_id,
           (p.worker_verified_at is not null),
           (select count(*)::int from public.experiences e where e.profile_id = a.applicant_id),
           p.experience_level,
           (select count(*)::int from public.certifications c where c.profile_id = a.applicant_id),
           case when not v_score then null else (
             select coalesce(sum(
                      (case when coalesce(btrim(a.answers ->> (q ->> 'id')), '') <> '' then 1 else 0 end)
                    + (case when q ->> 'type' = 'yesno'
                             and (a.answers -> (q ->> 'id') = 'true'::jsonb
                                  or a.answers ->> (q ->> 'id') = 'yes')
                            then 1 else 0 end)
                    ), 0)::int
               from jsonb_array_elements(
                      case jsonb_typeof(j.screening_questions)
                        when 'array' then j.screening_questions else '[]'::jsonb end) q
              where jsonb_typeof(a.answers) = 'object'
           ) end
      from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.profiles p on p.id = a.applicant_id
     where a.job_id = p_job_id;
end;
$$;

revoke all on function public.job_applicant_facets(uuid) from public, anon;
grant execute on function public.job_applicant_facets(uuid) to authenticated;
