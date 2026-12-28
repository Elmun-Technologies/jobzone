-- Channel delivery (0161): every open vacancy is owed to every channel it
-- belongs to until it was posted there, whenever the channel was added.

do $$
declare
  admin uuid := tests.user('cd-admin@test.uz');
  co uuid := tests.employer('cd-emp@test.uz', 'Baraka');
  co2 uuid := tests.employer('cd-emp2@test.uz', 'Bloklangan');
  cat_a uuid := (select id from public.job_categories order by id limit 1);
  cat_b uuid := (select id from public.job_categories order by id offset 1 limit 1);
  a_sam uuid; a_and uuid; b_sam uuid; none uuid; blocked uuid; expired uuid; draft uuid;
  got text;
begin
  update public.jobs set status = 'closed' where status = 'open';
  delete from public.telegram_channels;
  a_sam   := tests.job(co, 'A Samarqand');
  a_and   := tests.job(co, 'A Andijon');
  b_sam   := tests.job(co, 'B Samarqand');
  none    := tests.job(co, 'Hech qayer');
  blocked := tests.job(co2, 'Bloklangan');
  expired := tests.job(co, 'Eskirgan');
  draft   := tests.job(co, 'Qoralama', 'draft');
  update public.jobs set region = 'Samarqand', category_id = cat_a where id = a_sam;
  update public.jobs set region = 'Andijon', category_id = cat_a where id = a_and;
  update public.jobs set region = 'Samarqand', category_id = cat_b where id = b_sam;
  update public.jobs set region = null, category_id = null where id = none;
  update public.jobs set expires_at = now() - interval '1 day' where id = expired;
  perform set_config('app.moderating', '1', true);
  update public.companies set blocked_at = now() where id = co2;
  perform set_config('app.moderating', '', true);

  -- Nobody but the service role runs the queue or reads its tables.
  perform tests.login(tests.owner_of(co));
  perform tests.fails('select * from public.claim_channel_posts()', 'permission denied');
  perform tests.fails('select * from public.telegram_channel_posts', 'permission denied');
  perform tests.fails('select * from public.telegram_chat_state', 'permission denied');
  perform tests.fails('select public.kick_channel_posts()', 'permission denied');
  perform tests.fails('select * from public.admin_channel_delivery()', 'admin only');
  perform tests.superuser();

  -- No channel: nothing owed, no call.
  delete from private.app_secrets where name in ('telegram_channel_post_url', 'edge_shared_secret');
  insert into private.app_secrets (name, value) values
    ('telegram_channel_post_url', 'http://functions:9000/telegram-channel-post'), ('edge_shared_secret', 's3cret');
  delete from net.http_request_queue;
  assert public.kick_channel_posts() is null, 'called with no channel';

  -- Channels added after the vacancies opened are owed them all the same.
  insert into public.telegram_channels (category_id, region, chat_id, is_active, pending, lang) values
    (null,  null,        '@main',    true,  false, 'uz'),
    (null,  'Samarqand', '@sam',     true,  false, 'ru'),
    (cat_a, null,        '@a',       true,  false, 'uz'),
    (cat_a, 'Andijon',   '@a_and',   true,  false, 'uz'),
    (cat_b, null,        '@main',    true,  false, 'uz'),
    (cat_b, 'Samarqand', '@off',     false, false, 'uz'),
    (null,  null,        '-100777',  false, true,  'uz');
  assert public.kick_channel_posts() is not null, 'not called with posts owed';
  assert (select body = '{"mode":"post"}'::jsonb and headers->>'x-edge-secret' = 's3cret'
            from net.http_request_queue), 'wrong call';

  perform set_config('role', 'service_role', true);
  select string_agg(chat_id || ': ' || t, '; ' order by chat_id) into got from (
    select chat_id, string_agg(job->>'title', ', ' order by job->>'title') as t
      from public.claim_channel_posts() group by chat_id) x;
  -- main: every vacancy once, though the chat is mapped twice; a trade + region
  -- pair takes the vacancy from the trade channel; never a blocked company's,
  -- an expired one or a draft.
  assert got = '@a: A Samarqand; @a_and: A Andijon; '
            || '@main: A Andijon, A Samarqand, B Samarqand, Hech qayer; @sam: A Samarqand, B Samarqand',
    format('routing: %s', got);

  -- The chats are held by that run.
  assert (select count(*) from public.claim_channel_posts()) = 0, 'claimed twice';

  -- One is posted, one refused, two were not reached.
  update public.telegram_channel_posts set sent_at = now(), message_id = 5
   where chat_id = '@main' and job_id = a_and;
  update public.telegram_channel_posts set error = 'Bad Request'
   where chat_id = '@main' and job_id = a_sam;
  update public.telegram_channel_posts set claimed_at = null, attempts = 0
   where chat_id = '@main' and job_id in (b_sam, none);
  update public.telegram_chat_state set post_after = now() where chat_id = '@main';
  select string_agg(job->>'title', ', ' order by job->>'title') into got from public.claim_channel_posts();
  assert got = 'B Samarqand, Hech qayer', format('second run: %s', got);

  -- The refused one comes back after five minutes, three times at most.
  update public.telegram_channel_posts set claimed_at = now() - interval '6 minutes'
   where chat_id = '@main' and job_id = a_sam;
  update public.telegram_chat_state set post_after = now() where chat_id = '@main';
  select string_agg((job->>'title') || ' ' || attempts, ', ') into got from public.claim_channel_posts();
  assert got = 'A Samarqand 2', format('retry: %s', got);
  update public.telegram_channel_posts set claimed_at = now() - interval '6 minutes', attempts = 3
   where chat_id = '@main' and job_id = a_sam;
  update public.telegram_chat_state set post_after = now() where chat_id = '@main';
  assert (select count(*) from public.claim_channel_posts()) = 0, 'a fourth try';

  -- A new vacancy goes before the backlog; the backlog goes oldest first.
  perform tests.superuser();
  delete from public.telegram_channel_posts where chat_id = '@main';
  update public.jobs set first_published_at = now() - interval '3 days' where id = b_sam;
  update public.jobs set first_published_at = now() - interval '2 days' where id = a_sam;
  update public.jobs set first_published_at = now() - interval '1 day' where id = none;
  assert (select array_agg(c.job->>'title' || ' ' || c.fresh) from public.claim_channel_posts() c)
       = array['A Andijon true', 'B Samarqand false', 'A Samarqand false', 'Hech qayer false'], 'order';

  -- The backlog has one limit over all chats, the main channel served first;
  -- a new vacancy does not wait for it. A card already sent is handed on.
  perform tests.superuser();
  update public.telegram_channel_posts set sent_at = now(), lang = 'uz', photo_id = 'card-a'
   where chat_id = '@a' and job_id = a_sam;
  delete from public.telegram_channel_posts where chat_id in ('@main', '@a_and', '@sam');
  update public.telegram_chat_state set post_after = now() - interval '1 minute';
  perform set_config('role', 'service_role', true);
  select string_agg(chat_id || ' ' || (job->>'title') || coalesce(' ' || (job->>'photo_id'), ''), '; ' order by chat_id, job->>'title')
    into got from public.claim_channel_posts(p_backlog => 2);
  assert got = '@a_and A Andijon; @main A Andijon; @main A Samarqand card-a; @main B Samarqand',
    format('backlog limit: %s', got);
  assert (select post_after < now() from public.telegram_chat_state where chat_id = '@sam'),
    'a chat that got nothing was held';

  -- What the admin sees.
  perform tests.superuser();
  update public.telegram_channel_posts set sent_at = now() where chat_id = '@main' and job_id = a_and;
  update public.telegram_channel_posts set claimed_at = null where chat_id = '@main' and job_id <> a_and;
  update public.telegram_chat_state set error = 'Forbidden', error_at = now() where chat_id = '@sam';
  perform tests.login(admin, admin => true);
  assert (select sent = 1 and sent_today = 1 and queued = 3 and failed = 0 and last_sent_at is not null
            from public.admin_channel_delivery() where chat_id = '@main'), 'main channel numbers';
  assert (select error = 'Forbidden' from public.admin_channel_delivery() where chat_id = '@sam'), 'error not shown';
  assert (select count(*) from public.admin_channel_delivery()) = 4, 'a pending or switched-off channel is listed';
end $$;
