-- 0116_telegram_bot_username.sql
--
-- The web links a person's Telegram the way the app does: it mints a
-- one-time token (start_telegram_link, 0096) and opens
-- t.me/<bot>?start=<token>; the bot's /start handler finishes the link
-- (complete_telegram_link). For that link the web needs the bot's
-- username, and the bot token now lives in the admin panel (0111), not in
-- the web's environment.
--
-- So the server remembers it: whenever telegram-setup or the hourly digest
-- checks the webhook (ensureTelegramWebhook), and whenever the admin tests
-- the token in Integratsiyalar, the edge function asks Telegram's getMe and
-- stores the answer as platform_settings['telegram_bot'] = {"username": …}.
-- With no token the row is removed, so no client links to a bot that does
-- not answer. platform_settings is readable by everyone (0057); a bot's
-- username is public anyway.

create or replace function public.set_telegram_bot_username(p_username text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := nullif(btrim(coalesce(p_username, '')), '');
begin
  if v_name is null then
    delete from public.platform_settings where key = 'telegram_bot';
    return;
  end if;
  -- Telegram bot usernames: 5–32 letters, digits or underscores.
  if v_name !~ '^[A-Za-z0-9_]{5,32}$' then
    return;
  end if;
  insert into public.platform_settings (key, value, updated_at)
  values ('telegram_bot', jsonb_build_object('username', v_name), now())
  on conflict (key) do update
    set value = excluded.value, updated_at = now()
    where public.platform_settings.value is distinct from excluded.value;
end;
$$;

revoke all on function public.set_telegram_bot_username(text)
  from public, anon, authenticated;
grant execute on function public.set_telegram_bot_username(text) to service_role;

create or replace function public.telegram_bot_username()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select nullif(btrim(s.value ->> 'username'), '')
    from public.platform_settings s
   where s.key = 'telegram_bot';
$$;

revoke all on function public.telegram_bot_username() from public;
grant execute on function public.telegram_bot_username()
  to anon, authenticated, service_role;
