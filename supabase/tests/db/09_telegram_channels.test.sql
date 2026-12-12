-- Telegram channel auto-registration (0108): adding the bot to a channel files
-- it as pending; nothing is posted there or shown publicly until an admin
-- picks its slot; removing the bot switches it off.

do $$
declare
  admin uuid := tests.user('tg-admin@test.uz');
  plain uuid := tests.user('tg-plain@test.uz');
  r text;
  v_id uuid;
  v_other uuid;
begin
  -- Only the service role (telegram-webhook) may report what the bot saw.
  perform tests.login(plain);
  perform tests.fails(
    $q$select public.telegram_channel_seen('-1001234', 'X', null, 'administrator', true)$q$,
    'permission denied');
  perform tests.anon();
  perform tests.fails(
    $q$select public.telegram_channel_seen('-1001234', 'X', null, 'administrator', true)$q$,
    'permission denied');

  -- The bot is made an admin with the right to post: a pending, inactive row.
  perform tests.superuser();
  perform set_config('role', 'service_role', true);
  r := public.telegram_channel_seen('-1001234', 'Yolla Samarqand', '@yolla_samarqand', 'administrator', true);
  assert r = 'registered', format('first add: %s', r);
  perform tests.superuser();
  assert (select pending and not is_active and username = 'yolla_samarqand'
                 and lang = 'uz' and bot_status = 'administrator'
            from public.telegram_channels where chat_id = '-1001234'),
    'a new channel is not pending and inactive';

  -- Not public, and not a target, until an admin places it.
  perform tests.anon();
  assert tests.count($q$select 1 from public.telegram_channels where chat_id = '-1001234'$q$) = 0,
    'a pending channel is visible to visitors';

  -- A pending row does not hold the main slot: the main channel can still be
  -- added, and a second pending channel can sit next to the first.
  perform tests.login(admin, admin => true);
  perform public.admin_upsert_telegram_channel(null, null, null, '@yolla_ish', 'Yolla Ish', true, 'uz');
  perform tests.superuser();
  perform set_config('role', 'service_role', true);
  r := public.telegram_channel_seen('-1005555', 'Test kanal', null, 'administrator', true);
  assert r = 'registered', format('second pending channel: %s', r);

  -- Adding the bot again updates the row instead of filing it twice.
  r := public.telegram_channel_seen('-1001234', 'Yolla Samarqand (new)', 'yolla_samarqand', 'administrator', true);
  assert r = 'updated', format('second add: %s', r);
  perform tests.superuser();
  assert (select count(*) from public.telegram_channels where chat_id = '-1001234') = 1,
    'the same channel was filed twice';
  assert (select title from public.telegram_channels where chat_id = '-1001234') = 'Yolla Samarqand',
    'a later update overwrote the title';

  -- Without the right to post, or with junk input, nothing is filed.
  perform set_config('role', 'service_role', true);
  assert public.telegram_channel_seen('-1009999', 'No rights', null, 'administrator', false) = 'ignored',
    'an admin without post rights was registered';
  assert public.telegram_channel_seen('-1009998', 'Member', null, 'member', true) = 'ignored',
    'a plain member was registered';
  assert public.telegram_channel_seen('not-a-chat', 'X', null, 'administrator', true) = 'ignored',
    'a non-numeric chat id was accepted';
  assert public.telegram_channel_seen('-1009997', 'X', null, 'owner', true) = 'ignored',
    'an unknown status was accepted';
  perform tests.superuser();
  assert not exists (select 1 from public.telegram_channels
                      where chat_id in ('-1009999', '-1009998', 'not-a-chat', '-1009997')),
    'an ignored update filed a row';

  -- Only an admin places or dismisses a channel.
  v_id := (select id from public.telegram_channels where chat_id = '-1001234');
  v_other := (select id from public.telegram_channels where chat_id = '-1005555');
  perform tests.login(plain);
  perform tests.fails(format(
    $q$select public.admin_upsert_telegram_channel(%L, null, 'Samarqand', '-1001234', null, true, 'uz')$q$,
    v_id), 'admin only');
  perform tests.fails(format(
    $q$select public.admin_dismiss_telegram_channel(%L)$q$, v_other), 'admin only');

  -- Placing a pending channel in the main slot that is taken fails.
  perform tests.login(admin, admin => true);
  perform tests.fails(format(
    $q$select public.admin_upsert_telegram_channel(%L, null, null, '-1001234', null, true, 'uz')$q$,
    v_id), 'duplicate key');

  -- The admin makes it the Samarqand channel, in Russian.
  perform public.admin_upsert_telegram_channel(v_id, null, 'Samarqand', '-1001234', null, true, 'ru');
  perform tests.superuser();
  assert (select not pending and is_active and lang = 'ru' and region = 'Samarqand'
                 and title = 'Yolla Samarqand'
            from public.telegram_channels where id = v_id),
    'placing a pending channel did not make it a live region channel';
  perform tests.anon();
  assert tests.count($q$select 1 from public.telegram_channels where chat_id = '-1001234'$q$) = 1,
    'a placed channel is not public';

  -- A language outside uz/ru is refused.
  perform tests.login(admin, admin => true);
  perform tests.fails(format(
    $q$select public.admin_upsert_telegram_channel(%L, null, 'Samarqand', '-1001234', null, true, 'en')$q$,
    v_id), 'lang');

  -- Dismiss removes only a pending channel.
  perform public.admin_dismiss_telegram_channel(v_other);
  perform tests.fails(format(
    $q$select public.admin_dismiss_telegram_channel(%L)$q$, v_id), 'pending channel not found');
  perform tests.superuser();
  assert not exists (select 1 from public.telegram_channels where id = v_other),
    'a dismissed channel is still there';

  -- The bot is removed: the channel is switched off, and says why. The
  -- @username form of the same chat (mapped by hand) goes off with it.
  insert into public.telegram_channels (category_id, region, chat_id, title, is_active)
  values ((select id from public.job_categories order by sort_order limit 1), null,
          '@yolla_samarqand', 'Hand-mapped', true);
  perform set_config('role', 'service_role', true);
  r := public.telegram_channel_seen('-1001234', 'Yolla Samarqand', 'yolla_samarqand', 'left', false);
  assert r = 'updated', format('removal: %s', r);
  perform tests.superuser();
  assert not exists (select 1 from public.telegram_channels
                      where (chat_id = '-1001234' or chat_id = '@yolla_samarqand') and is_active),
    'a channel the bot left is still active';
  assert (select bot_status from public.telegram_channels where id = v_id) = 'left',
    'the removal is not recorded';

  -- Every admin action is audited.
  assert (select count(*) from public.admin_audit_log
           where action in ('telegram_channel.create', 'telegram_channel.update',
                            'telegram_channel.dismiss')) >= 3,
    'admin channel actions are not audited';
end $$;
