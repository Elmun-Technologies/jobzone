-- Posts of vacancies that are over leave the channels (0169).
do $$
declare
  co uuid := tests.employer('cp-emp@test.uz', 'Baraka');
  live uuid; shut uuid; just uuid; old uuid; banned uuid; got text;
begin
  update public.jobs set status = 'closed' where status in ('open', 'draft');
  delete from public.telegram_channel_posts;
  delete from public.telegram_channels;
  insert into public.telegram_channels (chat_id, title, is_active) values ('-1', 'Asosiy', true);
  live := tests.job(co, 'Ochiq'); shut := tests.job(co, 'Yopiq'); just := tests.job(co, 'Hozir yopildi');
  old := tests.job(co, 'Muddati oʻtgan'); banned := tests.job(co, 'Bloklangan');
  insert into public.telegram_channel_posts (chat_id, job_id, claimed_at, attempts, sent_at, message_id)
  select '-1', x.id, now(), 1, now(), x.m
    from (values (live, 1), (shut, 2), (just, 3), (old, 4), (banned, 5)) x(id, m);
  -- A channel that is switched off is left alone.
  insert into public.telegram_channel_posts (chat_id, job_id, claimed_at, attempts, sent_at, message_id)
  values ('-9', shut, now(), 1, now(), 22);

  perform set_config('session_replication_role', 'replica', true); -- set_updated_at() would stamp now()
  update public.jobs set status = 'closed', updated_at = now() - interval '1 hour' where id = shut;
  update public.jobs set status = 'closed', updated_at = now() where id = just;
  update public.jobs set expires_at = now() - interval '1 hour' where id = old;
  update public.jobs set blocked_at = now() where id = banned;
  perform set_config('session_replication_role', 'origin', true);

  perform set_config('role', 'service_role', true);
  select string_agg(chat_id || ':' || message_ids::text, ' ') into got from public.channel_posts_to_remove();
  assert got = '-1:{2,4,5}', format('to remove: %s', got);
  update public.telegram_channel_posts set removed_at = now() where chat_id = '-1' and message_id in (2, 4, 5);
  assert not exists (select 1 from public.channel_posts_to_remove()), 'a removed post is asked for again';
  perform tests.superuser();

  -- Closed: not posted again. Open again: owed again.
  perform public.kick_channel_clean();
  assert (select count(*) from public.telegram_channel_posts where removed_at is not null) = 3, 'a removed row was lost';
  update public.jobs set status = 'open' where id = shut;
  assert not exists (select 1 from public._channel_queue('-1') where job_id = shut), 'owed before the row is let go';
  perform public.kick_channel_clean();
  assert exists (select 1 from public._channel_queue('-1') where job_id = shut), 'a reopened vacancy is not posted again';
  assert not exists (select 1 from public._channel_queue('-1') where job_id = live), 'a live post was sent twice';

  perform tests.anon();
  perform tests.fails('select * from public.channel_posts_to_remove()', 'permission denied');
  perform tests.fails('select public.kick_channel_clean()', 'permission denied');
  perform tests.superuser();
end
$$;
