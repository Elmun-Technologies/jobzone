-- 0098_auth_sync_phone_spoof_and_email_hardening.sql
-- Auth-to-profile sync, verified-phone spoofing prevention, and email/broadcast hardening.
--
-- Findings addressed:
--   1. P0 Verified-phone spoofing (`public.guard_profile_verification`, 0016):
--      `guard_profile_verification()` blocked clients from setting
--      `phone_verified_at`, but when a profile ALREADY had a non-null
--      `phone_verified_at` and an unprivileged client updated `profiles.phone`
--      to a different phone number (or cleared it), `phone_verified_at`
--      remained non-null on the new unverified number. Comparing normalized
--      phone digits (`public.normalize_phone_digits`) clears
--      `phone_verified_at` whenever the underlying number changes without
--      verification (`app.granting_verification = '1'` or `is_admin()`), while
--      preserving verification across harmless formatting edits
--      (e.g. `+998901234567` <-> `+998 90 123 45 67` <-> `90 123 45 67`).
--   2. P0 Auth OTP confirmation & email-change sync (`auth.users` UPDATE):
--      Supabase Phone OTP (`signInWithOtp` -> `verifyOtp`) inserts `auth.users`
--      with `phone_confirmed_at = NULL` and sets `phone_confirmed_at = now()`
--      on a subsequent `UPDATE`. Without an `AFTER UPDATE` trigger on
--      `auth.users`, web OTP logins left `profiles.phone_verified_at = NULL`,
--      and `email_change` confirmations left `profiles.email` stale.
--      `public.sync_auth_user_changes()` atomically mirrors confirmed phone
--      state and confirmed email changes into `public.profiles`.
--   3. Email & broadcast RPC hardening (`0084_email_channel.sql`):
--      - `mark_alert_notifications_emailed`: null-safe `data` merge, scoped
--        strictly to `alert = true` rows, `EXECUTE` revoked from `anon` and
--        `authenticated` (service_role only).
--      - `dispatch_lifecycle_email`: `EXECUTE` revoked from `public`, `anon`,
--        and `authenticated` (trigger-only).
--      - `admin_broadcast`: revokes `EXECUTE` from `public` and `anon`, drops
--        any leftover temp table `_broadcast_targets` so repeated calls in a
--        single transaction succeed, and enforces title/body length bounds.

-- ===========================================================================
-- 1. Normalized phone comparison & verified-phone anti-spoofing guard
-- ===========================================================================

create or replace function public.normalize_phone_digits(p_raw text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_digits text;
begin
  if p_raw is null then
    return null;
  end if;

  v_digits := regexp_replace(p_raw, '[^0-9]', '', 'g');
  if v_digits = '' then
    return null;
  end if;

  -- Canonicalize Uzbek local 9-digit ("901234567") and 10-digit ("8901234567")
  -- inputs to the same 12-digit "998..." representation as "+998901234567".
  if char_length(v_digits) = 9 then
    v_digits := '998' || v_digits;
  elsif char_length(v_digits) = 10 and left(v_digits, 1) = '8' then
    v_digits := '998' || substr(v_digits, 2);
  end if;

  return v_digits;
end;
$$;

create or replace function public.guard_profile_verification()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.is_admin()
     or coalesce(current_setting('app.granting_verification', true), '') = '1' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.phone_verified_at := null;
    new.worker_verified_at := null;
    new.worker_verified_by := null;
    new.worker_verification_method := null;
  else
    -- Preserve existing worker verification fields unconditionally.
    new.worker_verified_at := old.worker_verified_at;
    new.worker_verified_by := old.worker_verified_by;
    new.worker_verification_method := old.worker_verification_method;

    -- If the underlying phone number changed (or was cleared) without OTP/admin
    -- verification, drop phone_verified_at so a verified SIM can never be
    -- swapped onto an unverified number.
    if public.normalize_phone_digits(new.phone)
       is distinct from public.normalize_phone_digits(old.phone) then
      new.phone_verified_at := null;
    else
      new.phone_verified_at := old.phone_verified_at;
    end if;
  end if;

  return new;
end;
$$;

-- ===========================================================================
-- 2. Auth -> Profile sync on phone OTP confirmation & email change
-- ===========================================================================

create or replace function public.sync_auth_user_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
begin
  if new.phone is not null and btrim(new.phone) <> '' then
    v_phone := btrim(new.phone);
    if left(v_phone, 1) <> '+' then
      v_phone := '+' || v_phone;
    end if;
  else
    v_phone := null;
  end if;

  -- Phone newly confirmed via OTP, or confirmed phone changed via phone_change OTP.
  if new.phone_confirmed_at is not null
     and (
       new.phone_confirmed_at is distinct from old.phone_confirmed_at
       or new.phone is distinct from old.phone
     ) then
    perform set_config('app.granting_verification', '1', true);
    update public.profiles
       set phone             = coalesce(v_phone, phone),
           phone_verified_at = coalesce(new.phone_confirmed_at, phone_verified_at)
     where id = new.id;
    perform set_config('app.granting_verification', '0', true);
  elsif old.phone_confirmed_at is not null and new.phone_confirmed_at is null then
    perform set_config('app.granting_verification', '1', true);
    update public.profiles
       set phone_verified_at = null
     where id = new.id;
    perform set_config('app.granting_verification', '0', true);
  end if;

  -- Confirmed email address change in auth.users -> mirror to profiles.email.
  if new.email is distinct from old.email
     and new.email is not null
     and btrim(new.email) <> '' then
    update public.profiles
       set email = btrim(new.email)
     where id = new.id
       and email is distinct from btrim(new.email);
  end if;

  return new;
end;
$$;

revoke all on function public.sync_auth_user_changes() from public, anon, authenticated;

drop trigger if exists on_auth_user_updated_sync on auth.users;
create trigger on_auth_user_updated_sync
  after update of phone, phone_confirmed_at, email on auth.users
  for each row
  execute function public.sync_auth_user_changes();

-- Backfill any existing accounts whose phone was already confirmed in auth.users
-- (e.g. earlier web OTP logins) while profiles.phone_verified_at stayed null.
do $$
begin
  perform set_config('app.granting_verification', '1', true);
  update public.profiles p
     set phone = coalesce(
           case
             when u.phone is not null and btrim(u.phone) <> '' then
               case when left(btrim(u.phone), 1) = '+' then btrim(u.phone) else '+' || btrim(u.phone) end
             else null
           end,
           p.phone
         ),
         phone_verified_at = coalesce(p.phone_verified_at, u.phone_confirmed_at)
    from auth.users u
   where u.id = p.id
     and u.phone_confirmed_at is not null
     and p.phone_verified_at is null;
  perform set_config('app.granting_verification', '0', true);
end $$;

-- ===========================================================================
-- 3. Email & broadcast RPC hardening
-- ===========================================================================

create or replace function public.mark_alert_notifications_emailed(p_ids uuid[])
returns integer
language sql
security definer
set search_path = public
as $$
  with updated as (
    update public.notifications
       set data = coalesce(data, '{}'::jsonb) || jsonb_build_object('emailed', true)
     where id = any(coalesce(p_ids, array[]::uuid[]))
       and coalesce((data->>'alert')::boolean, false) = true
    returning 1
  )
  select count(*)::int from updated;
$$;

revoke all on function public.mark_alert_notifications_emailed(uuid[]) from public, anon, authenticated;
grant execute on function public.mark_alert_notifications_emailed(uuid[]) to service_role;

revoke all on function public.dispatch_lifecycle_email() from public, anon, authenticated;

create or replace function public.admin_broadcast(
  p_title text,
  p_body text,
  p_audience text default 'all',
  p_city text default null,
  p_send_email boolean default false
) returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cap   int := 5000;
  v_count int;
  v_email boolean := coalesce(p_send_email, false);
  v_title text := btrim(coalesce(p_title, ''));
  v_body  text := nullif(btrim(coalesce(p_body, '')), '');
  v_city  text := nullif(btrim(coalesce(p_city, '')), '');
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;
  if p_audience not in ('all', 'seekers', 'employers') then
    raise exception 'invalid audience';
  end if;
  if v_title = '' then
    raise exception 'title is required';
  end if;
  if char_length(v_title) > 200 then
    raise exception 'title too long (max 200 chars)';
  end if;
  if v_body is not null and char_length(v_body) > 4000 then
    raise exception 'body too long (max 4000 chars)';
  end if;

  drop table if exists pg_temp._broadcast_targets;
  create temporary table _broadcast_targets on commit drop as
    select p.id
    from public.profiles p
    where p.suspended_at is null
      and (
        p_audience = 'all'
        or (p_audience = 'seekers' and p.role = 'job_seeker')
        or (p_audience = 'employers' and p.role = 'employer')
      )
      and (v_city is null or p.city = v_city);

  select count(*) into v_count from _broadcast_targets;
  if v_count = 0 then
    raise exception 'no recipients match this audience';
  end if;
  if v_count > v_cap then
    raise exception
      'audience too large (% recipients, max %) — narrow by city or split the send',
      v_count, v_cap;
  end if;

  insert into public.notifications (recipient_id, type, title, body, data)
    select t.id, 'system', v_title, v_body,
           jsonb_build_object(
             'broadcast', true,
             'audience',  p_audience,
             'email',     v_email
           )
    from _broadcast_targets t;

  perform public.admin_audit(
    'broadcast.send', 'notifications', null,
    jsonb_build_object(
      'audience', p_audience, 'city', v_city,
      'count', v_count, 'email', v_email
    )
  );

  return v_count;
end;
$$;

revoke all on function public.admin_broadcast(text, text, text, text, boolean) from public, anon;
grant execute on function public.admin_broadcast(text, text, text, text, boolean) to authenticated;
