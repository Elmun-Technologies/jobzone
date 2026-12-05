-- 0097_devices_storage_invites_and_calls_hardening.sql
-- Hardens Storage prefix RLS against non-UUID folder crashes, shared-phone FCM
-- device token registration, and candidate invitation integrity:
--
--   1. Safe UUID parsing in `storage.objects` RLS (`0006` / `0077`):
--      - Policies on `certificates` and `chat-attachments` cast
--        `((storage.foldername(name))[1])::uuid` directly. Any object whose
--        first path segment is not a UUID (such as Supabase Studio's
--        `.emptyFolderPlaceholder`) raised `22P02 invalid input syntax for
--        type uuid` during Storage list/select queries.
--      - Add `public.try_parse_uuid(text)` (`IMMUTABLE`) and rewrite those
--        policies to short-circuit cleanly to `false` when the prefix is null
--        or non-UUID.
--
--   2. Shared-device FCM token handoff (`0008`):
--      - `public.devices.fcm_token` is `UNIQUE` while RLS enforces
--        `auth.uid() = profile_id`. When User B signs in on a physical phone
--        previously used by User A, Firebase issues the same `fcm_token`:
--        direct table `UPSERT` fails under RLS (`42501`/`23505`) AND leaves
--        User A's push notifications routing to User B's handset.
--      - Add `register_my_device(p_fcm_token, p_platform)` and
--        `unregister_my_device(p_fcm_token)` (`SECURITY DEFINER`,
--        `authenticated`-only) to atomically reassign the physical device
--        token to `auth.uid()` on sign-in and remove it on sign-out.
--
--   3. Candidate invitation integrity & concurrency (`0050` / `0079`):
--      - Harden `public.invite_candidate(p_job_id, p_candidate)` to forbid
--        self-invites, require an `open`, unexpired, unblocked vacancy under
--        an unblocked company, require an existing non-suspended candidate,
--        skip candidates who have already applied, and serialize concurrent
--        double-taps via `pg_advisory_xact_lock`.

-- ===========================================================================
-- 1. Safe UUID helper & crash-proof Storage RLS policies
-- ===========================================================================
create or replace function public.try_parse_uuid(p_raw text)
returns uuid
language sql
immutable
strict
set search_path = public
as $$
  select case
    when btrim(p_raw) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then btrim(p_raw)::uuid
    else null
  end;
$$;

grant execute on function public.try_parse_uuid(text)
  to anon, authenticated, service_role;

drop policy if exists "recruiter can read applicant certificates" on storage.objects;
create policy "recruiter can read applicant certificates"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'certificates'
    and public.try_parse_uuid((storage.foldername(name))[1]) is not null
    and public.is_recruiter_of(public.try_parse_uuid((storage.foldername(name))[1]))
  );

drop policy if exists "participants can read chat attachments" on storage.objects;
create policy "participants can read chat attachments"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-attachments'
    and public.try_parse_uuid((storage.foldername(name))[1]) is not null
    and public.is_conversation_participant(
      public.try_parse_uuid((storage.foldername(name))[1])
    )
  );

drop policy if exists "participants can write chat attachments" on storage.objects;
create policy "participants can write chat attachments"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-attachments'
    and public.try_parse_uuid((storage.foldername(name))[1]) is not null
    and public.is_conversation_participant(
      public.try_parse_uuid((storage.foldername(name))[1])
    )
  );

-- ===========================================================================
-- 2. Shared-device FCM registration RPCs
-- ===========================================================================
create or replace function public.register_my_device(
  p_fcm_token text,
  p_platform  text default 'mobile'
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_token    text := btrim(coalesce(p_fcm_token, ''));
  v_platform text := lower(btrim(coalesce(p_platform, 'mobile')));
begin
  if v_uid is null then
    raise exception 'auth required';
  end if;
  if v_token = '' or char_length(v_token) > 4096 then
    raise exception 'invalid fcm_token';
  end if;
  if v_platform not in ('mobile', 'web') then
    raise exception 'invalid platform';
  end if;

  insert into public.devices (profile_id, fcm_token, platform, updated_at)
  values (v_uid, v_token, v_platform, now())
  on conflict (fcm_token) do update
    set profile_id = excluded.profile_id,
        platform   = excluded.platform,
        updated_at = now();
end;
$$;

revoke all on function public.register_my_device(text, text) from public, anon;
grant execute on function public.register_my_device(text, text) to authenticated;

create or replace function public.unregister_my_device(p_fcm_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_token text := btrim(coalesce(p_fcm_token, ''));
begin
  if v_uid is null or v_token = '' then
    return;
  end if;

  delete from public.devices
   where profile_id = v_uid
     and fcm_token  = v_token;
end;
$$;

revoke all on function public.unregister_my_device(text) from public, anon;
grant execute on function public.unregister_my_device(text) to authenticated;

-- ===========================================================================
-- 3. Hardened & concurrency-safe candidate invitation RPC
-- ===========================================================================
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

  -- Serialize concurrent invite taps for the same (job, candidate) pair.
  perform pg_advisory_xact_lock(
    hashtextextended(p_job_id::text || ':' || p_candidate::text, 0)
  );

  -- No-op if the candidate already applied (and hasn't withdrawn) or was
  -- already invited to this vacancy.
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
