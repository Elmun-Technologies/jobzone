-- Alerts when vacancies stop reaching Telegram or stop arriving (0166).
do $$
declare
  co uuid := tests.employer('da-emp@test.uz', 'Baraka');
  adm uuid := tests.user('da-admin@test.uz');
  seeker uuid := tests.user('da-seeker@test.uz');
  j uuid; src uuid; n int; got text;
begin
  perform tests.login(adm, admin => true); perform tests.superuser();
  update public.jobs set status = 'closed' where status in ('open', 'draft');
  delete from public.telegram_channels; delete from public.telegram_channel_posts;
  delete from public.imported_posts; update public.import_sources set is_active = false;
  delete from public.notifications;
  insert into public.telegram_channels (chat_id, title, created_at) values ('@main', 'Yolla Ish', now() - interval '9 days');
  j := tests.job(co, 'Omborchi'); perform tests.superuser();

  -- Just opened: on its way.
  assert (select count(*) from private.delivery_problems(14)) = 0, 'a new vacancy is not late';

  -- Waiting for 25 minutes, but the channel is busy with the others.
  update public.jobs set first_published_at = now() - interval '25 minutes' where id = j;
  insert into public.telegram_channel_posts (chat_id, job_id, claimed_at, attempts, sent_at)
  values ('@main', tests.job(co, 'Kassir'), now(), 1, now() - interval '2 minutes');
  perform tests.superuser();
  assert (select count(*) from private.delivery_problems(14)) = 0, 'a busy channel is not stopped';
  -- Busy or not, an hour is too long.
  update public.jobs set first_published_at = now() - interval '61 minutes' where id = j;
  assert (select count(*) from private.delivery_problems(14)) = 1, 'an hour is late';

  -- Stopped: the first check only notes it, the second one tells.
  update public.jobs set first_published_at = now() - interval '25 minutes' where id = j;
  update public.telegram_channel_posts set sent_at = now() - interval '11 minutes';
  insert into public.telegram_chat_state (chat_id, error) values ('@main', 'Forbidden: bot was kicked')
  on conflict (chat_id) do update set error = excluded.error;
  assert public.check_delivery(14) = 0, 'told at first sight';
  assert not exists (select 1 from public.notifications), 'told at first sight';
  update private.delivery_alerts set first_seen = now() - interval '5 minutes';
  assert public.check_delivery(3) = 0, 'told at night';
  assert public.check_delivery(14) = 1, 'not told';
  select string_agg(recipient_id::text || '|' || type || '|' || title || '|' || body, ';') into got from public.notifications;
  assert got = adm::text || '|system|🔴 Yolla: nosozlik|• «Yolla Ish» kanaliga 1 ta ish chiqmay turibdi, '
            || 'eng eskisi 25 daqiqa kutyapti (Forbidden: bot was kicked)', format('alert: %s', got);
  assert public.check_delivery(14) = 0, 'told twice';
  -- Six hours on, still wrong.
  update private.delivery_alerts set notified_at = now() - interval '7 hours';
  assert public.check_delivery(14) = 1, 'no reminder';

  -- Posted: said once that it is over.
  delete from public.notifications;
  insert into public.telegram_channel_posts (chat_id, job_id, claimed_at, attempts, sent_at) values ('@main', j, now(), 1, now());
  assert public.check_delivery(14) = 0 and not exists (select 1 from public.notifications), 'over too soon';
  update private.delivery_alerts set seen_at = now() - interval '16 minutes';
  perform public.check_delivery(14); perform public.check_delivery(14);
  select string_agg(title || '|' || body, ';') into got from public.notifications;
  assert got = '✅ Yolla: tuzaldi|• «Yolla Ish» kanaliga postlar yana chiqyapti', format('over: %s', got);
  assert not exists (select 1 from private.delivery_alerts), 'kept';

  -- A channel added today owes the earlier vacancies: that is backlog.
  insert into public.telegram_channels (chat_id, title, region) values ('@new', 'Yangi', 'Samarqand');
  update public.jobs set region = 'Samarqand', first_published_at = now() - interval '2 days' where id = j;
  assert (select count(*) from private.delivery_problems(14)) = 0, 'backlog is not a fault';

  -- Refused for good.
  for n in 1..3 loop
    insert into public.telegram_channel_posts (chat_id, job_id, claimed_at, attempts, error)
    values ('@main', tests.job(co, 'Ish ' || n), now() - interval '1 hour', 3, 'Bad Request');
    perform tests.superuser();
  end loop;
  select string_agg(kind || '|' || detail, ';') into got from private.delivery_problems(14);
  assert got = 'posts_failed|Bir kunda 3 ta post Telegramga chiqmadi va qayta urinilmaydi: Bad Request', format('failed: %s', got);
  delete from public.telegram_channels;

  -- The import. No active source: nobody expects anything.
  assert (select count(*) from private.delivery_problems(14)) = 0, 'an import that is off';
  insert into public.import_sources (kind, handle, last_run_at, created_at)
  values ('telegram', 'da_kanal', now() - interval '3 hours', now() - interval '9 days') returning id into src;
  assert (select string_agg(kind, ',') from private.delivery_problems(14)) = 'import_sources', 'sources not read';
  update public.import_sources set last_run_at = now() where id = src;
  assert (select string_agg(kind, ',') from private.delivery_problems(14)) = 'import_quiet', 'three quiet hours';
  assert not exists (select 1 from private.delivery_problems(11)) and not exists (select 1 from private.delivery_problems(23)),
    'the night is quiet';
  update public.jobs set source_name = 'Kanal' where id = j;
  assert (select count(*) from private.delivery_problems(14)) = 0, 'a vacancy came in';
  insert into public.imported_posts (source_id, external_id, raw_text, text_hash, created_at, reason)
  select src, 'da-' || x, 'Ish', 'da-' || x, now() - interval '2 hours', 'anthropic 400: credit balance is too low'
    from generate_series(1, 3) x;
  insert into public.imported_posts (source_id, external_id, raw_text, text_hash, status, processed_at, reason) values
    (src, 'da-d', 'Ish', 'da-1', 'duplicate', now(), null),
    (src, 'da-s', 'Ish', 'da-s', 'rejected', now(), 'stale: posted more than 3 days ago');
  select string_agg(kind || '|' || detail, ';') into got from private.delivery_problems(14);
  assert got = 'import_reading|Eʼlon importi: 3 ta eʼlon oʻqilmay turibdi, Claude javob bermayapti '
            || '(anthropic 400: credit balance is too low)', format('reading: %s', got);
  insert into public.imported_posts (source_id, external_id, raw_text, text_hash, status, processed_at)
  values (src, 'da-r', 'Reklama', 'da-r', 'not_vacancy', now());
  assert (select count(*) from private.delivery_problems(14)) = 0, 'Claude is reading';

  perform tests.login(adm, admin => true);
  perform tests.fails('select public.check_delivery()', 'permission denied');
  perform tests.fails('select * from private.delivery_alerts', 'permission denied');
end $$;
