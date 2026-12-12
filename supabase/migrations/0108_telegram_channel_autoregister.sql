-- 0108_telegram_channel_autoregister.sql
-- The Telegram network sets itself up from the bot's side.
--
-- Until now a channel joined the network only when an admin typed its chat id
-- into the CMS (0058/0101). Now:
--
-- 1. Adding the bot to a channel as an admin registers the channel. Telegram
--    sends the bot a `my_chat_member` update; `telegram-webhook` passes it to
--    `telegram_channel_seen()`, which files the channel as *pending*:
--    inactive, with no trade and no region, so nothing is posted to it and the
--    public list does not show it. An admin then picks its trade, region and
--    language in the CMS, which makes it a normal channel. Anyone can add a
--    bot to their own channel, so nothing goes live without that step.
--    When the bot is removed or loses the right to post, every row of that
--    chat is switched off and the admin sees why.
--
-- 2. Each channel has a language (`lang`, uz or ru) for its posts and links.
--
-- 3. The main channel gets a digest instead of one post per vacancy: at a few
--    hundred vacancies a day one post each would bury its readers. The hourly
--    cron calls `telegram-channel-post` with `{"mode":"digest"}`; the function
--    lists the vacancies opened since `last_digest_at` and moves the mark.
--    Trade and region channels keep one post per vacancy.

alter table public.telegram_channels
  add column if not exists pending        boolean not null default false,
  add column if not exists username       text,
  add column if not exists bot_status     text,
  add column if not exists bot_status_at  timestamptz,
  add column if not exists lang           text not null default 'uz',
  add column if not exists last_digest_at timestamptz;

alter table public.telegram_channels
  drop constraint if exists telegram_channels_lang_check;
alter table public.telegram_channels
  add constraint telegram_channels_lang_check check (lang in ('uz', 'ru'));

-- A pending row has neither a trade nor a region, the same shape as the main
-- channel, so the one-main and one-per-region rules (0101) must skip it.
drop index if exists public.telegram_channels_main_unique_idx;
create unique index telegram_channels_main_unique_idx
  on public.telegram_channels ((true))
  where category_id is null and region is null and not pending;

drop index if exists public.telegram_channels_region_unique_idx;
create unique index telegram_channels_region_unique_idx
  on public.telegram_channels (region)
  where category_id is null and region is not null and not pending;

-- One pending row per chat: a bot added twice must not file it twice.
create unique index if not exists telegram_channels_pending_chat_idx
  on public.telegram_channels (chat_id)
  where pending;

-- ---------------------------------------------------------------------------
-- Called by telegram-webhook (service role) for every `my_chat_member` update
-- of a channel. Returns what it did: 'registered', 'updated' or 'ignored'.
-- ---------------------------------------------------------------------------
create or replace function public.telegram_channel_seen(
  p_chat_id  text,
  p_title    text,
  p_username text,
  p_status   text,
  p_can_post boolean
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat     text := nullif(btrim(coalesce(p_chat_id, '')), '');
  v_title    text := nullif(left(btrim(coalesce(p_title, '')), 160), '');
  v_username text := nullif(btrim(ltrim(coalesce(p_username, ''), '@')), '');
  v_status   text := lower(btrim(coalesce(p_status, '')));
  v_can_post boolean;
  v_matched  integer;
begin
  if v_chat is null or v_chat !~ '^-?[0-9]{1,20}$' then
    return 'ignored';
  end if;
  if v_status not in ('creator', 'administrator', 'member', 'restricted', 'left', 'kicked') then
    return 'ignored';
  end if;
  if v_username is not null and v_username !~ '^[A-Za-z0-9_]{4,64}$' then
    v_username := null;
  end if;
  -- A creator can always post; an administrator only with the right.
  v_can_post := v_status = 'creator'
             or (v_status = 'administrator' and coalesce(p_can_post, false));

  -- Rows of this chat: mapped by its numeric id, or by its @username (the
  -- CMS has always accepted either).
  update public.telegram_channels
     set username      = coalesce(v_username, username),
         title         = coalesce(title, v_title),
         bot_status    = case when v_can_post then 'administrator' else v_status end,
         bot_status_at = now(),
         is_active     = case when v_can_post then is_active else false end
   where chat_id = v_chat
      or (v_username is not null and lower(chat_id) = '@' || lower(v_username));
  get diagnostics v_matched = row_count;

  if v_matched > 0 then
    return 'updated';
  end if;
  if not v_can_post then
    return 'ignored';
  end if;

  insert into public.telegram_channels
    (category_id, region, chat_id, title, username, is_active, pending,
     bot_status, bot_status_at)
  values
    (null, null, v_chat, v_title, v_username, false, true,
     'administrator', now())
  on conflict (chat_id) where pending do nothing;
  return 'registered';
end;
$$;

revoke all on function public.telegram_channel_seen(text, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.telegram_channel_seen(text, text, text, text, boolean)
  to service_role;

-- ---------------------------------------------------------------------------
-- 0101 body plus the language; saving a row in the CMS also takes it out of
-- pending. The signature changes, so the old one goes first.
-- ---------------------------------------------------------------------------
drop function if exists public.admin_upsert_telegram_channel(uuid, uuid, text, text, text, boolean);

create or replace function public.admin_upsert_telegram_channel(
  p_id          uuid default null,
  p_category_id uuid default null,
  p_region      text default null,
  p_chat_id     text default null,
  p_title       text default null,
  p_is_active   boolean default true,
  p_lang        text default 'uz'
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
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if v_chat is null then raise exception 'chat_id is required'; end if;
  if v_lang not in ('uz', 'ru') then raise exception 'lang must be uz or ru'; end if;

  if p_id is null then
    insert into public.telegram_channels
      (category_id, region, chat_id, title, is_active, lang, pending)
    values
      (p_category_id, v_region, v_chat, v_title, coalesce(p_is_active, true), v_lang, false)
    returning id into v_id;
    perform public.admin_audit(
      'telegram_channel.create', 'telegram_channel', v_id::text,
      jsonb_build_object('category_id', p_category_id, 'region', v_region,
                         'chat_id', v_chat, 'lang', v_lang)
    );
  else
    update public.telegram_channels
       set category_id = p_category_id,
           region      = v_region,
           chat_id     = v_chat,
           title       = coalesce(v_title, title),
           is_active   = coalesce(p_is_active, true),
           lang        = v_lang,
           pending     = false
     where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'channel not found'; end if;
    perform public.admin_audit(
      'telegram_channel.update', 'telegram_channel', v_id::text,
      jsonb_build_object('category_id', p_category_id, 'region', v_region,
                         'chat_id', v_chat, 'lang', v_lang)
    );
  end if;

  return v_id;
end;
$$;

revoke all on function public.admin_upsert_telegram_channel(uuid, uuid, text, text, text, boolean, text)
  from public, anon;
grant execute on function public.admin_upsert_telegram_channel(uuid, uuid, text, text, text, boolean, text)
  to authenticated;

-- Dismiss a pending channel (a stranger added the bot, or a test channel).
-- Only pending rows: a working channel is switched off, not deleted.
create or replace function public.admin_dismiss_telegram_channel(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat text;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  delete from public.telegram_channels
   where id = p_id and pending
  returning chat_id into v_chat;
  if v_chat is null then raise exception 'pending channel not found'; end if;
  perform public.admin_audit(
    'telegram_channel.dismiss', 'telegram_channel', p_id::text,
    jsonb_build_object('chat_id', v_chat)
  );
end;
$$;

revoke all on function public.admin_dismiss_telegram_channel(uuid) from public, anon;
grant execute on function public.admin_dismiss_telegram_channel(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Hourly digest for the main channel, where pg_cron exists (the self-hosted
-- stack and Supabase; not the CI Postgres). It calls the same function the
-- per-vacancy trigger calls, at the URL the deploy writes into
-- private.app_secrets, and does nothing while that URL is unset.
-- ---------------------------------------------------------------------------
do $do$
begin
  -- pg_cron must be preloaded to be created; where it is installed but not
  -- preloaded, skip it rather than fail the migration.
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
    exception when others then
      raise notice 'pg_cron not available (%), digest not scheduled', sqlerrm;
    end;
  end if;

  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'yolla-telegram-digest', '5 * * * *',
      $job$
        select net.http_post(
          url     := s.value,
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-edge-secret', coalesce(
              (select value from private.app_secrets where name = 'edge_shared_secret'), '')),
          body    := '{"mode":"digest"}'::jsonb
        )
          from private.app_secrets s
         where s.name = 'telegram_channel_post_url'
           and coalesce(s.value, '') <> '';
      $job$
    );
  end if;
end
$do$;
