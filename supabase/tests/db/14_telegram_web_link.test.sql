-- Linking Telegram from the web (0115): the bot's username is set by the
-- service role only and read by anyone; the token handshake links only the
-- token's owner, who alone sees and removes the link.

do $$
declare
  me     uuid := tests.user('tg-web-me@test.uz');
  other  uuid := tests.user('tg-web-other@test.uz');
  token  text;
  ok     boolean;
begin
  -- Only the service role sets the username.
  perform tests.login(me);
  perform tests.fails($q$select public.set_telegram_bot_username('yolla_bot')$q$,
    'permission denied');
  perform tests.anon();
  perform tests.fails($q$select public.set_telegram_bot_username('yolla_bot')$q$,
    'permission denied');
  assert public.telegram_bot_username() is null, 'no bot before the server sets one';

  perform set_config('role', 'service_role', true);
  perform public.set_telegram_bot_username('Yolla_jobs_bot');
  perform public.set_telegram_bot_username('bad name!');   -- ignored
  perform public.set_telegram_bot_username('abc');         -- too short, ignored

  -- Anyone reads it.
  perform tests.anon();
  assert public.telegram_bot_username() = 'Yolla_jobs_bot',
    format('anon reads the bot: %s', public.telegram_bot_username());
  perform tests.login(other);
  assert public.telegram_bot_username() = 'Yolla_jobs_bot', 'a user reads the bot';
  -- RLS has no write policy: the update matches nothing.
  update public.platform_settings set value = '{"username":"evil_bot"}' where key = 'telegram_bot';
  perform tests.superuser();
  assert (select value ->> 'username' from public.platform_settings where key = 'telegram_bot')
    = 'Yolla_jobs_bot', 'a client cannot rewrite the bot';

  -- The handshake: a token minted by me links my profile only.
  perform tests.anon();
  perform tests.fails($q$select public.start_telegram_link()$q$);
  perform tests.login(me);
  token := public.start_telegram_link();
  assert length(token) = 32, format('token: %s', token);
  perform tests.fails(
    format($q$select public.complete_telegram_link(%L, '9001', 'me')$q$, token),
    'permission denied');

  perform set_config('role', 'service_role', true);
  assert public.complete_telegram_link('wrong', '9001', 'me') = false, 'unknown token';
  ok := public.complete_telegram_link(token, '9001', 'me');
  assert ok, 'own token links';
  assert public.complete_telegram_link(token, '9002', 'me') = false, 'a token links once';

  perform tests.login(me);
  assert tests.count($q$select 1 from public.telegram_links$q$) = 1, 'I see my link';
  perform tests.login(other);
  assert tests.count($q$select 1 from public.telegram_links$q$) = 0, 'others do not';
  delete from public.telegram_links;   -- RLS: removes nothing of mine
  perform tests.login(me);
  assert tests.count($q$select 1 from public.telegram_links$q$) = 1, 'still linked';
  delete from public.telegram_links where profile_id = me;
  assert tests.count($q$select 1 from public.telegram_links$q$) = 0, 'I unlinked';

  -- No token on the server: the row goes, so nobody links to a dead bot.
  perform set_config('role', 'service_role', true);
  perform public.set_telegram_bot_username(null);
  perform tests.anon();
  assert public.telegram_bot_username() is null, 'cleared';
end;
$$;
