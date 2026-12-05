-- 0096_auth_telegram_ai_and_admin_hardening.sql
-- Hardens authentication provisioning, account deletion cleanup, Telegram
-- link & channel auto-post pipelines, category CMS slug integrity, and admin
-- moderation / broadcast / settings RPCs:
--
--   1. Auth user provisioning (`public.handle_new_user`, 0009) & phone
--      verification (`public.confirm_phone`, 0016):
--      - Clamp `raw_user_meta_data->>'role'` to `'employer'` else `'job_seeker'`
--        so malformed/empty signup metadata can never trigger a `23514`
--        `profiles_role_check` crash during `INSERT INTO auth.users`.
--      - Default `preferred_locale` to `'uz'` (honoring `'uz'|'ru'|'en'` from
--        signup metadata) and sync `phone` + `phone_verified_at` on phone-OTP
--        signups and inside `confirm_phone()`.
--
--   2. Account deletion orphan-vacancy cleanup (`0070`):
--      - `companies.owner_id` uses `ON DELETE SET NULL` when an employer
--        deletes their account, which previously left all of their `open` and
--        scheduled `draft` vacancies live on `job_feed` with nobody left to
--        read applications. Add `trg_close_orphaned_company_jobs` to close
--        active/draft/paused vacancies (`status = 'closed', publish_at = null`)
--        automatically whenever `companies.owner_id` transitions to `NULL`.
--      - Bound `log_account_deletion` reason length and restrict execute to
--        `service_role`.
--
--   3. Telegram link handshake (`0020`) & channel CMS (`0058`):
--      - Upgrade `start_telegram_link()` to 122-bit `gen_random_uuid()` hex
--        tokens (within Telegram's 64-char `/start` limit) and purge expired /
--        prior tokens for `auth.uid()`.
--      - Add `service_role`-only `complete_telegram_link(p_token, p_chat_id,
--        p_username)` so re-linking a Telegram chat that previously belonged to
--        another/deleted Yollla profile atomically reassigns `telegram_chat_id`
--        instead of failing on `telegram_links_telegram_chat_id_key` (`23505`).
--      - Deduplicate catch-all (`region IS NULL`) rows in `telegram_channels`
--        and add `telegram_channels_catchall_unique_idx` (`UNIQUE (category_id)
--        WHERE region IS NULL`), since standard `UNIQUE (category_id, region)`
--        permits duplicate `NULL` regions.
--      - Skip blocked jobs and blocked companies inside
--        `telegram_channel_dispatch()`.
--
--   4. Category CMS overload resolution & slug integrity (`0053`/`0058`/`0069`):
--      - `0058` added a 7-arg `admin_upsert_category(..., p_banner_url)` with
--        no slug validation, while `0069` hardened only the 6-arg overload —
--        leaving 6-arg named calls ambiguous (`42725`) and 7-arg calls from the
--        production web panel completely unvalidated.
--      - Drop the 6-arg overload and unify on the single 7-arg signature
--        (`p_banner_url default null`) with strict slug regex validation,
--        `https://` banner URL validation, cross-category retired-slug
--        collision prevention, and automatic cleanup of same-category retired
--        slugs when renamed back.
--
--   5. Admin moderation, grants, broadcast & settings hardening
--      (`0037`/`0039`/`0054`/`0056`/`0057`/`0069`/`0084`):
--      - Forbid self-demotion in `admin_set_profile_admin` and self-suspension
--        in `admin_set_profile_suspended` (`cannot_modify_self`).
--      - Raise `'not_found'` when moderation RPCs target non-existent rows
--        instead of recording phantom audit entries.
--      - Bound `admin_broadcast` title/body lengths and make `_broadcast_targets`
--        re-entrant within a single transaction.
--      - Revoke `PUBLIC` and `anon` execute across all admin/internal RPCs.

-- ===========================================================================
-- 1. Auth user provisioning & phone confirmation sync
-- ===========================================================================
alter table public.profiles
  alter column preferred_locale set default 'uz';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role   text;
  v_locale text;
  v_phone  text;
begin
  v_role := case
    when new.raw_user_meta_data->>'role' = 'employer' then 'employer'
    else 'job_seeker'
  end;

  v_locale := case
    when new.raw_user_meta_data->>'locale' in ('uz', 'ru', 'en')
      then new.raw_user_meta_data->>'locale'
    else 'uz'
  end;

  if new.phone is not null and btrim(new.phone) <> '' then
    v_phone := btrim(new.phone);
    if left(v_phone, 1) <> '+' then
      v_phone := '+' || v_phone;
    end if;
  end if;

  if new.phone_confirmed_at is not null then
    perform set_config('app.granting_verification', '1', true);
  end if;

  insert into public.profiles (
    id, email, phone, full_name, role, preferred_locale, phone_verified_at
  )
  values (
    new.id,
    new.email,
    v_phone,
    nullif(btrim(coalesce(new.raw_user_meta_data->>'full_name', '')), ''),
    v_role,
    v_locale,
    new.phone_confirmed_at
  )
  on conflict (id) do nothing;

  if new.phone_confirmed_at is not null then
    perform set_config('app.granting_verification', '0', true);
  end if;

  insert into public.user_preferences (profile_id)
  values (new.id)
  on conflict do nothing;

  insert into public.notification_settings (profile_id)
  values (new.id)
  on conflict do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create or replace function public.confirm_phone()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid          uuid := auth.uid();
  v_auth_phone   text;
  v_confirmed_at timestamptz;
begin
  if v_uid is null then
    raise exception 'auth required';
  end if;

  select u.phone, u.phone_confirmed_at
    into v_auth_phone, v_confirmed_at
    from auth.users u
   where u.id = v_uid;

  if v_confirmed_at is null then
    raise exception 'phone not confirmed';
  end if;

  if v_auth_phone is not null and btrim(v_auth_phone) <> '' then
    v_auth_phone := btrim(v_auth_phone);
    if left(v_auth_phone, 1) <> '+' then
      v_auth_phone := '+' || v_auth_phone;
    end if;
  else
    v_auth_phone := null;
  end if;

  perform set_config('app.granting_verification', '1', true);
  update public.profiles
     set phone_verified_at = coalesce(phone_verified_at, now()),
         phone             = coalesce(v_auth_phone, phone)
   where id = v_uid;
  perform set_config('app.granting_verification', '0', true);
end;
$$;

revoke all on function public.confirm_phone() from public, anon;
grant execute on function public.confirm_phone() to authenticated;

-- ===========================================================================
-- 2. Account deletion: close orphaned company jobs & lock log RPC
-- ===========================================================================
create or replace function public.close_orphaned_company_jobs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.owner_id is not null and new.owner_id is null then
    update public.jobs
       set status     = 'closed',
           publish_at = null
     where company_id = new.id
       and (status in ('open', 'paused') or publish_at is not null);
  end if;
  return new;
end;
$$;

revoke all on function public.close_orphaned_company_jobs() from public, anon, authenticated;

drop trigger if exists trg_close_orphaned_company_jobs on public.companies;
create trigger trg_close_orphaned_company_jobs
  after update of owner_id on public.companies
  for each row
  when (old.owner_id is not null and new.owner_id is null)
  execute function public.close_orphaned_company_jobs();

create or replace function public.log_account_deletion(
  p_user    uuid,
  p_reason  text default null,
  p_ip_hash text default null,
  p_meta    jsonb default '{}'::jsonb
) returns void
language sql
security definer
set search_path = public
as $$
  insert into public.account_deletion_log (user_id, reason, ip_hash, meta)
  values (
    p_user,
    nullif(left(btrim(coalesce(p_reason, '')), 500), ''),
    nullif(left(btrim(coalesce(p_ip_hash, '')), 128), ''),
    coalesce(p_meta, '{}'::jsonb)
  );
$$;

revoke all on function public.log_account_deletion(uuid, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.log_account_deletion(uuid, text, text, jsonb)
  to service_role;

-- ===========================================================================
-- 3. Telegram link handshake & channel CMS deduplication
-- ===========================================================================
create or replace function public.start_telegram_link()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_token text;
begin
  if v_uid is null then
    raise exception 'auth required';
  end if;

  -- Purge expired tokens globally and replace any prior unredeemed token for
  -- this profile so at most one active token exists per user.
  delete from public.telegram_link_tokens
   where profile_id = v_uid
      or expires_at <= now();

  v_token := replace(gen_random_uuid()::text, '-', '');
  insert into public.telegram_link_tokens (token, profile_id)
  values (v_token, v_uid);
  return v_token;
end;
$$;

revoke all on function public.start_telegram_link() from public, anon;
grant execute on function public.start_telegram_link() to authenticated;

create or replace function public.complete_telegram_link(
  p_token    text,
  p_chat_id  text,
  p_username text default null
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile_id uuid;
  v_chat       text := nullif(btrim(coalesce(p_chat_id, '')), '');
  v_user       text := nullif(btrim(coalesce(p_username, '')), '');
begin
  if coalesce(btrim(p_token), '') = '' or v_chat is null then
    return false;
  end if;

  delete from public.telegram_link_tokens
   where token = btrim(p_token)
     and expires_at > now()
  returning profile_id into v_profile_id;

  if v_profile_id is null then
    return false;
  end if;

  -- If this Telegram chat was previously linked to another (or old) profile,
  -- detach that stale binding before upserting on `profile_id`.
  delete from public.telegram_links
   where telegram_chat_id = v_chat
     and profile_id <> v_profile_id;

  insert into public.telegram_links (profile_id, telegram_chat_id, username, linked_at)
  values (v_profile_id, v_chat, v_user, now())
  on conflict (profile_id) do update
    set telegram_chat_id = excluded.telegram_chat_id,
        username         = excluded.username,
        linked_at        = now();

  return true;
end;
$$;

revoke all on function public.complete_telegram_link(text, text, text)
  from public, anon, authenticated;
grant execute on function public.complete_telegram_link(text, text, text)
  to service_role;

-- Deduplicate any duplicate catch-all (`region IS NULL`) channel rows per
-- category before creating the partial unique index.
delete from public.telegram_channels tc
 using (
   select id
     from (
       select id,
              row_number() over (
                partition by category_id
                order by is_active desc, created_at desc, id desc
              ) as rn
         from public.telegram_channels
        where region is null
     ) ranked
    where ranked.rn > 1
 ) dup
 where tc.id = dup.id;

create unique index if not exists telegram_channels_catchall_unique_idx
  on public.telegram_channels (category_id)
  where region is null;

create or replace function public.admin_upsert_telegram_channel(
  p_id          uuid default null,
  p_category_id uuid default null,
  p_region      text default null,
  p_chat_id     text default null,
  p_title       text default null,
  p_is_active   boolean default true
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
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_category_id is null then raise exception 'category is required'; end if;
  if v_chat is null then raise exception 'chat_id is required'; end if;

  if p_id is null then
    insert into public.telegram_channels (category_id, region, chat_id, title, is_active)
    values (p_category_id, v_region, v_chat, v_title, coalesce(p_is_active, true))
    returning id into v_id;
    perform public.admin_audit(
      'telegram_channel.create', 'telegram_channel', v_id::text,
      jsonb_build_object('category_id', p_category_id, 'region', v_region, 'chat_id', v_chat)
    );
  else
    update public.telegram_channels
       set category_id = p_category_id,
           region      = v_region,
           chat_id     = v_chat,
           title       = v_title,
           is_active   = coalesce(p_is_active, true)
     where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'channel not found'; end if;
    perform public.admin_audit(
      'telegram_channel.update', 'telegram_channel', v_id::text,
      jsonb_build_object('category_id', p_category_id, 'region', v_region, 'chat_id', v_chat)
    );
  end if;

  return v_id;
end;
$$;

revoke all on function public.admin_upsert_telegram_channel(uuid, uuid, text, text, text, boolean)
  from public, anon;
grant execute on function public.admin_upsert_telegram_channel(uuid, uuid, text, text, text, boolean)
  to authenticated;

revoke all on function public.admin_set_telegram_channel_active(uuid, boolean)
  from public, anon;
grant execute on function public.admin_set_telegram_channel_active(uuid, boolean)
  to authenticated;

create or replace function public.telegram_channel_dispatch()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_url    text := coalesce(
    (select value from private.app_secrets where name = 'telegram_channel_post_url'),
    current_setting('app.telegram_channel_post_url', true));
  v_secret text := coalesce(
    (select value from private.app_secrets where name = 'edge_shared_secret'),
    current_setting('app.edge_shared_secret', true));
begin
  if v_url is null or v_url = '' then
    return new;
  end if;
  if new.status <> 'open' or new.blocked_at is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'open' then
    return new;
  end if;
  if exists (
    select 1
      from public.companies c
     where c.id = new.company_id
       and c.blocked_at is not null
  ) then
    return new;
  end if;

  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-edge-secret', coalesce(v_secret, '')),
    body    := jsonb_build_object('job_id', new.id)
  );
  return new;
end;
$$;

revoke all on function public.telegram_channel_dispatch()
  from public, anon, authenticated;

-- ===========================================================================
-- 4. Unified & slug-validated admin_upsert_category
-- ===========================================================================
drop function if exists public.admin_upsert_category(uuid, text, text, text, int, boolean);

create or replace function public.record_category_slug_rename()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.slug is distinct from old.slug and old.slug is not null then
    insert into public.job_category_slug_history (slug, category_id)
    values (old.slug, new.id)
    on conflict (slug) do update
      set category_id = excluded.category_id,
          retired_at  = now();
  end if;
  -- If a category is renamed back to one of its own previously retired slugs,
  -- remove the history redirect row so the live slug isn't also in history.
  delete from public.job_category_slug_history
   where slug = new.slug
     and category_id = new.id;
  return new;
end;
$$;

revoke all on function public.record_category_slug_rename()
  from public, anon, authenticated;

create or replace function public.admin_upsert_category(
  p_id         uuid default null,
  p_name       text default null,
  p_slug       text default null,
  p_icon       text default null,
  p_sort_order int default 0,
  p_is_active  boolean default true,
  p_banner_url text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id     uuid;
  v_name   text := btrim(coalesce(p_name, ''));
  v_slug   text := lower(btrim(coalesce(p_slug, '')));
  v_icon   text := nullif(btrim(coalesce(p_icon, '')), '');
  v_banner text := nullif(btrim(coalesce(p_banner_url, '')), '');
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if v_name = '' or v_slug = '' then
    raise exception 'name and slug are required';
  end if;
  if not v_slug ~ '^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$' then
    raise exception 'slug must be lowercase letters, digits, and internal dashes only';
  end if;
  if v_banner is not null and not v_banner ~* '^https://\S+$' then
    raise exception 'banner_url must be an https URL';
  end if;

  if exists (
    select 1
      from public.job_category_slug_history h
     where h.slug = v_slug
       and (p_id is null or h.category_id <> p_id)
  ) then
    raise exception 'slug collides with a retired category redirect';
  end if;

  if p_id is null then
    insert into public.job_categories (name, slug, icon, sort_order, is_active, banner_url)
    values (
      v_name, v_slug, v_icon,
      coalesce(p_sort_order, 0), coalesce(p_is_active, true), v_banner
    )
    returning id into v_id;
    perform public.admin_audit(
      'category.create', 'job_category', v_id::text,
      jsonb_build_object('name', v_name, 'slug', v_slug)
    );
  else
    update public.job_categories
       set name       = v_name,
           slug       = v_slug,
           icon       = v_icon,
           sort_order = coalesce(p_sort_order, 0),
           is_active  = coalesce(p_is_active, true),
           banner_url = v_banner
     where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'category not found'; end if;
    perform public.admin_audit(
      'category.update', 'job_category', v_id::text,
      jsonb_build_object('name', v_name, 'slug', v_slug)
    );
  end if;

  return v_id;
end;
$$;

revoke all on function public.admin_upsert_category(uuid, text, text, text, int, boolean, text)
  from public, anon;
grant execute on function public.admin_upsert_category(uuid, text, text, text, int, boolean, text)
  to authenticated;

revoke all on function public.admin_set_category_active(uuid, boolean)
  from public, anon;
grant execute on function public.admin_set_category_active(uuid, boolean)
  to authenticated;

-- ===========================================================================
-- 5. Admin moderation, grants, broadcast & settings hardening
-- ===========================================================================
create or replace function public.admin_set_profile_admin(
  p_profile  uuid,
  p_is_admin boolean
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_profile = auth.uid() and coalesce(p_is_admin, false) = false then
    raise exception 'cannot_modify_self';
  end if;

  perform set_config('app.moderating', '1', true);
  update public.profiles
     set is_admin = coalesce(p_is_admin, false)
   where id = p_profile;
  if not found then
    perform set_config('app.moderating', '0', true);
    raise exception 'profile not found';
  end if;
  perform set_config('app.moderating', '0', true);

  perform public.admin_audit(
    'profile.set_admin', 'profiles', p_profile::text,
    jsonb_build_object('is_admin', coalesce(p_is_admin, false))
  );
end;
$$;

revoke all on function public.admin_set_profile_admin(uuid, boolean) from public, anon;
grant execute on function public.admin_set_profile_admin(uuid, boolean) to authenticated;

create or replace function public.admin_set_profile_suspended(
  p_profile   uuid,
  p_suspended boolean,
  p_reason    text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_profile = auth.uid() and coalesce(p_suspended, false) = true then
    raise exception 'cannot_modify_self';
  end if;

  perform set_config('app.moderating', '1', true);
  update public.profiles
     set suspended_at     = case when p_suspended then now() end,
         suspended_by     = case when p_suspended then auth.uid() end,
         suspended_reason = case when p_suspended then v_reason end
   where id = p_profile;
  if not found then
    perform set_config('app.moderating', '0', true);
    raise exception 'profile not found';
  end if;
  perform set_config('app.moderating', '0', true);

  perform public.admin_audit(
    case when p_suspended then 'profile.suspend' else 'profile.unsuspend' end,
    'profiles', p_profile::text,
    jsonb_build_object('reason', v_reason)
  );
end;
$$;

revoke all on function public.admin_set_profile_suspended(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_profile_suspended(uuid, boolean, text) to authenticated;

create or replace function public.admin_set_job_blocked(
  p_job     uuid,
  p_blocked boolean,
  p_reason  text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner  uuid;
  v_title  text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'admin only'; end if;

  perform set_config('app.moderating', '1', true);
  update public.jobs
     set blocked_at     = case when p_blocked then now() end,
         blocked_by     = case when p_blocked then auth.uid() end,
         blocked_reason = case when p_blocked then v_reason end
   where id = p_job;
  if not found then
    perform set_config('app.moderating', '0', true);
    raise exception 'job not found';
  end if;
  perform set_config('app.moderating', '0', true);

  select c.owner_id, j.title
    into v_owner, v_title
    from public.jobs j
    join public.companies c on c.id = j.company_id
   where j.id = p_job;

  if p_blocked and v_owner is not null then
    insert into public.notifications (recipient_id, type, title, body, data)
    values (
      v_owner,
      'system',
      'E''lon bloklandi',
      coalesce(v_title, '') || case when v_reason is not null then ' — ' || v_reason else '' end,
      jsonb_build_object('job_id', p_job)
    );
  end if;

  perform public.admin_audit(
    case when p_blocked then 'job.block' else 'job.unblock' end,
    'jobs', p_job::text,
    jsonb_build_object('reason', v_reason)
  );
end;
$$;

revoke all on function public.admin_set_job_blocked(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_job_blocked(uuid, boolean, text) to authenticated;

create or replace function public.admin_set_company_blocked(
  p_company uuid,
  p_blocked boolean,
  p_reason  text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner  uuid;
  v_name   text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'admin only'; end if;

  perform set_config('app.moderating', '1', true);
  update public.companies
     set blocked_at     = case when p_blocked then now() end,
         blocked_by     = case when p_blocked then auth.uid() end,
         blocked_reason = case when p_blocked then v_reason end
   where id = p_company
  returning owner_id, name into v_owner, v_name;
  if not found then
    perform set_config('app.moderating', '0', true);
    raise exception 'company not found';
  end if;
  perform set_config('app.moderating', '0', true);

  if p_blocked and v_owner is not null then
    insert into public.notifications (recipient_id, type, title, body, data)
    values (
      v_owner,
      'system',
      'Kompaniya bloklandi',
      coalesce(v_name, '') || case when v_reason is not null then ' — ' || v_reason else '' end,
      jsonb_build_object('company_id', p_company)
    );
  end if;

  perform public.admin_audit(
    case when p_blocked then 'company.block' else 'company.unblock' end,
    'companies', p_company::text,
    jsonb_build_object('reason', v_reason)
  );
end;
$$;

revoke all on function public.admin_set_company_blocked(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_company_blocked(uuid, boolean, text) to authenticated;

create or replace function public.admin_set_company_review_hidden(
  p_review uuid,
  p_hidden boolean,
  p_reason text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'admin only'; end if;

  perform set_config('app.moderating', '1', true);
  update public.company_reviews
     set hidden_at     = case when p_hidden then now() end,
         hidden_by     = case when p_hidden then auth.uid() end,
         hidden_reason = case when p_hidden then v_reason end
   where id = p_review;
  if not found then
    perform set_config('app.moderating', '0', true);
    raise exception 'review not found';
  end if;
  perform set_config('app.moderating', '0', true);

  perform public.admin_audit(
    case when p_hidden then 'company_review.hide' else 'company_review.show' end,
    'company_reviews', p_review::text,
    jsonb_build_object('reason', v_reason)
  );
end;
$$;

revoke all on function public.admin_set_company_review_hidden(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_company_review_hidden(uuid, boolean, text) to authenticated;

create or replace function public.admin_set_worker_review_hidden(
  p_review uuid,
  p_hidden boolean,
  p_reason text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'admin only'; end if;

  perform set_config('app.moderating', '1', true);
  update public.worker_reviews
     set hidden_at     = case when p_hidden then now() end,
         hidden_by     = case when p_hidden then auth.uid() end,
         hidden_reason = case when p_hidden then v_reason end
   where id = p_review;
  if not found then
    perform set_config('app.moderating', '0', true);
    raise exception 'review not found';
  end if;
  perform set_config('app.moderating', '0', true);

  perform public.admin_audit(
    case when p_hidden then 'worker_review.hide' else 'worker_review.show' end,
    'worker_reviews', p_review::text,
    jsonb_build_object('reason', v_reason)
  );
end;
$$;

revoke all on function public.admin_set_worker_review_hidden(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_worker_review_hidden(uuid, boolean, text) to authenticated;

create or replace function public.admin_broadcast(
  p_title      text,
  p_body       text,
  p_audience   text default 'all',
  p_city       text default null,
  p_send_email boolean default false
) returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cap   int := 5000;
  v_count int;
  v_title text := btrim(coalesce(p_title, ''));
  v_body  text := nullif(btrim(coalesce(p_body, '')), '');
  v_city  text := nullif(btrim(coalesce(p_city, '')), '');
  v_email boolean := coalesce(p_send_email, false);
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_audience not in ('all', 'seekers', 'employers') then
    raise exception 'invalid audience';
  end if;
  if v_title = '' then
    raise exception 'title is required';
  end if;
  if char_length(v_title) > 200 then
    raise exception 'title too long (max 200)';
  end if;
  if v_body is not null and char_length(v_body) > 4000 then
    raise exception 'body too long (max 4000)';
  end if;

  create temporary table if not exists _broadcast_targets (
    id uuid primary key
  ) on commit drop;
  truncate _broadcast_targets;

  insert into _broadcast_targets (id)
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
  select t.id,
         'system',
         v_title,
         v_body,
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

revoke all on function public.admin_set_setting(text, jsonb) from public, anon;
grant execute on function public.admin_set_setting(text, jsonb) to authenticated;

revoke all on function public.admin_dashboard_stats(int) from public, anon;
grant execute on function public.admin_dashboard_stats(int) to authenticated;

revoke all on function public.admin_set_company_verification(uuid, text) from public, anon;
grant execute on function public.admin_set_company_verification(uuid, text) to authenticated;

revoke all on function public.admin_unset_company_verification(uuid, text) from public, anon;
grant execute on function public.admin_unset_company_verification(uuid, text) to authenticated;

revoke all on function public.admin_set_worker_verification(uuid, text) from public, anon;
grant execute on function public.admin_set_worker_verification(uuid, text) to authenticated;

revoke all on function public.admin_unset_worker_verification(uuid, text) from public, anon;
grant execute on function public.admin_unset_worker_verification(uuid, text) to authenticated;

-- ===========================================================================
-- 6. Telegram Gateway SMS hook: restore GUC fallback & extensions search_path
-- ===========================================================================
create or replace function public.send_sms_telegram(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token text := coalesce(
    (select value from private.app_secrets where name = 'telegram_gateway_token'),
    current_setting('app.telegram_gateway_token', true)
  );
  v_phone text := nullif(btrim(coalesce(event->'user'->>'phone', '')), '');
  v_otp   text := nullif(btrim(coalesce(event->'sms'->>'otp', '')), '');
begin
  if v_token is null or v_token = '' then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 500,
      'message', 'telegram_gateway_token is not configured'));
  end if;
  if v_phone is null or v_otp is null then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 400,
      'message', 'missing phone or otp in hook payload'));
  end if;

  if left(v_phone, 1) <> '+' then
    v_phone := '+' || v_phone;
  end if;

  perform net.http_post(
    url     := 'https://gatewayapi.telegram.org/sendVerificationMessage',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer ' || v_token),
    body    := jsonb_build_object('phone_number', v_phone, 'code', v_otp)
  );

  return '{}'::jsonb;
end;
$$;

revoke all on function public.send_sms_telegram(jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.send_sms_telegram(jsonb) to supabase_auth_admin;
  end if;
end $$;

