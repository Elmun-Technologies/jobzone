-- New accounts are private by default. Existing explicit availability choices
-- remain intact. Sharing the saved commute area is separate and starts off.
alter table public.profiles
  alter column is_open_to_work set default false,
  add column share_commute_area boolean not null default false;

-- Reviews and new chats with opted-in candidates only need a display name.
-- Opening a thread creates both participant rows before the peer responds
-- (0117). That alone must not reveal even the name of a private account.
create or replace view public.profiles_public with (security_barrier = true) as
  select p.id, p.full_name,
    case when access.related then p.headline end as headline,
    case when access.related then p.avatar_url end as avatar_url,
    case when access.related then p.cover_url end as cover_url,
    case when access.related then p.city end as city,
    case when access.related then p.country end as country,
    access.related and p.is_open_to_work as is_open_to_work,
    access.related and p.phone_verified_at is not null as phone_verified,
    access.related and p.worker_verified_at is not null as worker_verified,
    case when access.related then p.availability end as availability
  from public.profiles p
  join public.profiles viewer on viewer.id = auth.uid() and viewer.suspended_at is null
  cross join lateral (
    select count(*) > 0 as shared,
           coalesce(bool_or(exists (
             select from public.messages m
              where m.conversation_id = peer.conversation_id
                and m.sender_id = peer.profile_id and m.deleted_at is null
           )), false) as peer_wrote
      from public.conversation_participants peer
      join public.conversation_participants me using (conversation_id)
     where peer.profile_id = p.id and me.profile_id = auth.uid()
  ) chat
  cross join lateral (
    select (p.id = auth.uid() or chat.peer_wrote
        or exists (select 1 from public.applications a
                    where a.applicant_id = p.id and public.is_job_owner(a.job_id))
    ) as related
    offset 0
  ) access
  where p.suspended_at is null
    and (access.related
      or (chat.shared and viewer.role = 'employer' and p.role = 'job_seeker' and p.is_open_to_work)
      or exists (
        select from public.company_reviews cr
          join public.companies c on c.id = cr.company_id
         where cr.author_id = p.id and cr.hidden_at is null and c.blocked_at is null
      ));

-- Do not expose the profile point itself, including older unrounded points.
-- Withdrawing consent, closing the vacancy or ending the process removes access.
create or replace view public.applicant_locations with (security_barrier = true) as
  select distinct a.applicant_id,
    round(p.lat::numeric, 2)::double precision as lat,
    round(p.lng::numeric, 2)::double precision as lng
  from public.applications a
  join public.profiles p on p.id = a.applicant_id
  join public.jobs j on j.id = a.job_id
  join public.companies c on c.id = j.company_id
  where p.share_commute_area and p.suspended_at is null
    and p.lat between -90 and 90 and p.lng between -180 and 180
    and a.current_status in ('submitted', 'viewed', 'shortlisted', 'interview', 'offer')
    and j.status = 'open' and j.blocked_at is null and c.blocked_at is null
    and (j.expires_at is null or j.expires_at > now())
    and public.is_job_owner(a.job_id)
    and exists (select 1 from public.profiles me where me.id = auth.uid() and me.suspended_at is null);
revoke all on public.profiles_public, public.applicant_locations from public, anon;
grant select on public.profiles_public, public.applicant_locations to authenticated;

-- Keep the wire format compatible with older mobile builds. A previous
-- default silently added a minimum age to every listing. Do not rewrite
-- historical postings or trigger publication notifications during rollout.
alter table public.jobs alter column age_min drop default;
create function public.neutral_job_requirements()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  new.age_min := null;
  new.age_max := null;
  new.preferred_gender := 'any';
  return new;
end;
$$;
revoke all on function public.neutral_job_requirements() from public, anon, authenticated;
create trigger neutral_job_requirements
  before insert or update of age_min, age_max, preferred_gender, status on public.jobs
  for each row execute function public.neutral_job_requirements();

-- A recommendation can go stale before the employer clicks Invite. Recheck
-- consent inside 0117's invitation transaction and serialize it with opt-outs.
-- Keep ownership, vacancy, deduplication and monthly quota checks intact.
create or replace function public.invite_candidate(
  p_job_id    uuid,
  p_candidate uuid
) returns void
language plpgsql
security definer
set search_path = pg_catalog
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
       and p.role = 'job_seeker' and p.is_open_to_work and p.suspended_at is null
       for share of p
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
