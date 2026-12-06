-- 0101_telegram_channel_network.sql
-- The Yolla Telegram network: a main channel, trade channels and region
-- channels, with every open vacancy posted to each one that fits.
--
-- 0058 mapped one channel per (category, region) pair, with `region is null`
-- as the category's catch-all, and telegram-channel-post sent a vacancy to the
-- exact pair or else the catch-all, so each vacancy reached one channel. The
-- network now has three kinds of channel, told apart by which keys are set:
--
--   category_id | region  | channel
--   ------------+---------+-------------------------------------------------
--   null        | null    | main: every vacancy           (@yolla_ish)
--   set         | null    | trade: every vacancy of it    (@yolla_ombor)
--   null        | set     | region: every vacancy in it   (@yolla_samarqand)
--   set         | set     | trade + region pair (0058, still supported)
--
-- telegram-channel-post sends a vacancy to the main channel, to its trade
-- channel (the exact pair when one exists, else the trade catch-all, as
-- before) and to its region channel. Duplicate chat ids are posted once.
-- Existing rows keep their meaning, so no data changes.

alter table public.telegram_channels
  alter column category_id drop not null;

-- At most one main channel, and one channel per region-wide slot. The 0058
-- unique (category_id, region) treats nulls as distinct, so these partial
-- indexes carry the rule for the new kinds (0096 already does it for the
-- trade catch-all).
create unique index if not exists telegram_channels_main_unique_idx
  on public.telegram_channels ((true))
  where category_id is null and region is null;

create unique index if not exists telegram_channels_region_unique_idx
  on public.telegram_channels (region)
  where category_id is null and region is not null;

-- 0096 body, with the category now optional (null = all trades).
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
