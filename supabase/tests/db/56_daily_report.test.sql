-- 0159: the morning report's numbers, its readers and its switch.
do $$
declare
  admin_uid uuid := tests.user('daily-admin@test.uz');
  plain uuid := tests.user('daily-plain@test.uz');
  co uuid := tests.employer('daily-co@test.uz', 'Kunlik Co');
  s uuid; i int; j uuid; r jsonb;
  y date := (now() at time zone 'Asia/Tashkent')::date - 1;
begin
  perform tests.login(admin_uid, admin => true);
  perform tests.superuser();
  update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"role":"admin"}' where id = admin_uid;
  insert into public.telegram_links (profile_id, telegram_chat_id) values (admin_uid, '700'), (plain, '701');
  assert (select array_agg(c) from public.daily_report_chats() c) = array['700'], 'only admins get it';
  assert not exists (select 1 from public.daily_report_chats('701')), 'a plain chat is not an admin';

  j := tests.job(co, 'Oshpaz');
  perform tests.superuser();
  update public.jobs set created_at = now() - interval '1 day' where id = j;
  insert into public.job_view_days (job_id, day, views) values (j, y, 40);
  for i in 1..3 loop
    s := tests.user('daily-s' || i || '@test.uz');
    perform tests.superuser();
    update public.profiles set role = 'job_seeker', desired_positions = array['Enaga', 'Няня'], created_at = public._insight_at(y) + interval '5 hours' where id = s;
  end loop;
  insert into public.wallet_transactions (company_id, kind, amount_uzs, status, completed_at) values
    (co, 'topup', 50000, 'completed', public._insight_at(y) + interval '1 hour'), (co, 'topup', 70000, 'completed', public._insight_at(y) - interval '1 minute');
  insert into public.content_reports (target_type, target_id, reason) values ('job', j, 'spam');

  r := public.daily_report(y);
  assert r->'now' @> '{"seekers":3,"cash":50000,"payments":1,"views":40}', format('now %s', r->'now');
  assert (r->'before'->>'cash')::int = 70000, 'the day before is not yesterday';
  assert r->'top_job'->>'title' = 'Oshpaz' and r->'gap' @> '{"trade":"Tarbiyachi va enaga","seekers":3,"open":0}', format('job %s', r);
  assert (r->'todo'->>'reports')::int >= 1 and jsonb_array_length(r->'line') = 7, 'todo';
  assert (r->'week' = 'null') = (extract(isodow from y) <> 7), 'the week closes on Monday morning';

  perform tests.login(plain);
  perform tests.fails(format('select public.daily_report(%L)', y), 'permission denied');
  perform tests.fails('select * from public.daily_report_chats()', 'permission denied');
  perform tests.fails('select * from public.daily_report_log', 'permission denied');
  perform tests.fails('select public.admin_daily_report_state()', 'admin only');
  perform tests.fails('select public.admin_set_daily_report(false)', 'admin only');
  perform tests.login(admin_uid, admin => true);
  assert public.admin_daily_report_state() @> '{"enabled":true,"linked":true,"admins":1}', 'state';
  perform public.admin_set_daily_report(false);
  assert (public.admin_daily_report_state()->>'enabled')::boolean = false, 'off';
  perform tests.superuser();
  assert public.kick_daily_report() is null, 'nothing is sent while it is off';
end $$;
