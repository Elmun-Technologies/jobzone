-- The invite link of a channel without a @username (0167).
do $$
declare
  admin_uid uuid := tests.user('ci-admin@test.uz');
  ch uuid;
  link text := 'https://t.me/+AbCdEfGh1234';
begin
  delete from public.telegram_channels;
  perform tests.login(admin_uid, admin => true);
  ch := public.admin_upsert_telegram_channel(null, null, null, '-1001', 'Yopiq', true, 'uz');

  perform tests.superuser();
  perform set_config('role', 'service_role', true);
  update public.telegram_channels set invite_url = link where chat_id = '-1001';
  perform tests.fails($q$update public.telegram_channels set invite_url = 'https://evil.uz/+AbCdEfGh1234'$q$, 'invite_url_check');
  perform tests.fails($q$update public.telegram_channels set invite_url = 'https://t.me/+AbCdEfGh1234?x=1'$q$, 'invite_url_check');

  perform tests.superuser();
  perform tests.anon();
  assert (select invite_url from public.telegram_channels where id = ch) = link, 'a visitor does not see the link';
  -- No update policy: a client's write changes nothing, or is refused.
  begin
    update public.telegram_channels set invite_url = 'https://t.me/+ZzZzZzZz9999';
  exception when insufficient_privilege then null;
  end;
  perform tests.superuser();
  assert (select invite_url from public.telegram_channels where id = ch) = link, 'a visitor changed the link';

  -- An edit that keeps the chat keeps the link; another chat drops it.
  perform tests.login(admin_uid, admin => true);
  perform public.admin_upsert_telegram_channel(ch, null, null, '-1001', 'Yangi nom', true, 'uz');
  assert (select invite_url from public.telegram_channels where id = ch) = link, 'renaming lost the link';
  perform public.admin_upsert_telegram_channel(ch, null, null, '-1002', 'Yangi nom', true, 'uz');
  assert (select invite_url from public.telegram_channels where id = ch) is null, 'the old chat''s link stayed';
end
$$;
