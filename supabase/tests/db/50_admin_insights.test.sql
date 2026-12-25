-- 0153: visits, what they did, and the admin panel's readers.
do $$
declare
  admin_uid uuid := tests.user('admin-insight@test.uz');
  co uuid := tests.employer('insight-co@test.uz');
  seeker uuid := tests.user('insight-seeker@test.uz');
  hot uuid := tests.job(co, 'Kassir');
  cold uuid := tests.job(co, 'Farrosh');
  gpt uuid := extensions.gen_random_uuid();
  tg uuid := extensions.gen_random_uuid();
  app uuid;
  d1 date := (now() at time zone 'Asia/Tashkent')::date - 6;
  d2 date := (now() at time zone 'Asia/Tashkent')::date;
  r jsonb;
  f text;
begin
  update public.jobs set posted_at = now() - interval '5 days' where id in (hot, cold);
  update public.profiles set role = 'job_seeker', full_name = 'Anvar', desired_positions = '{Kassir}', phone = '+998901112233', summary = 'x' where id = seeker;

  perform public.log_site_visit(gpt, 'chatgpt', 'ai', 'chatgpt.com', null, null, 'job', hot, 'mobile', 'uz');
  perform public.log_site_visit(gpt, 'google', 'search', null, null, null, 'home', null, 'mobile', 'uz');
  perform public.log_site_visit(tg, 'telegram', 'messenger', 't.me', 'post', 'kanal', 'home', null, 'desktop', 'ru');
  for i in 1..3 loop perform public.log_site_event(gpt, 'job_open', hot); end loop;
  perform public.log_site_event(gpt, 'phone_click', hot);
  perform public.log_site_event(gpt, 'page');
  perform public.log_site_event(gpt, 'signup');
  -- Unknown visits and vacancies are dropped, not raised.
  perform public.log_site_event(extensions.gen_random_uuid(), 'job_open', hot);
  perform public.log_site_event(tg, 'job_open', extensions.gen_random_uuid());
  insert into public.job_view_days (job_id, day, views) values (hot, (now() at time zone 'Asia/Tashkent')::date, 12);

  perform tests.login(seeker);
  insert into public.applications (job_id, applicant_id) values (hot, seeker) returning id into app;
  perform tests.superuser();
  insert into public.application_status_history (application_id, status) values (app, 'interview');

  -- Nobody but an admin reads; no client writes.
  foreach f in array array[format('public.admin_traffic(%L::date,%L::date)', d1, d2), format('public.admin_job_interest(%L::date,%L::date)', d1, d2), format('public.admin_seekers(%L::date,%L::date)', d1, d2),
    format('public.admin_employers(%L::date,%L::date)', d1, d2), format('public.admin_job_insight(%L,%L,%L)', hot, d1, d2), format('public.admin_person(%L)', seeker)] loop
    perform tests.login(seeker);
    perform tests.fails('select ' || f, 'admin only');
    perform tests.anon();
    perform tests.fails('select ' || f, 'permission denied');
  end loop;
  perform tests.login(seeker);
  perform tests.fails(format('select public.log_site_event(%L, ''signup'')', gpt), 'permission denied');
  perform tests.fails('select * from public.site_visits', 'permission denied');

  perform tests.login(admin_uid, admin => true);
  r := public.admin_traffic(d1, d2);
  assert (r #>> '{totals,visits}')::int = 2 and (r #>> '{totals,pages}')::int = 3, format('totals %s', r->'totals');
  assert (select s @> '{"source":"chatgpt","group":"ai","visits":1,"opened":1,"contacted":1,"signed_up":1,"applied":0}'
            from jsonb_array_elements(r->'sources') s where s->>'source' = 'chatgpt'), format('sources %s', r->'sources');
  assert jsonb_array_length(r->'daily') = 7 and jsonb_array_length(r->'hours') = 24, 'series length';
  r := public.admin_traffic(d1, d2, 'chatgpt');
  assert (r #>> '{totals,visits}')::int = 1 and r #>> '{jobs,0,title}' = 'Kassir' and r #>> '{hosts,0,label}' = 'chatgpt.com',
    format('drill %s', r);

  r := public.admin_job_interest(d1, d2);
  assert (r #>> '{rows,0,id}')::uuid = hot and (r->>'total')::int = 1, format('most viewed %s', r->'rows');
  assert (r #>> '{rows,0,views}')::int = 12 and (r #>> '{rows,0,contacts}')::int = 1 and (r #>> '{rows,0,applications}')::int = 1, 'counts';
  assert (r #>> '{summary,unseen}')::int = 1 and (r #>> '{summary,open}')::int = 2, format('summary %s', r->'summary');
  r := public.admin_job_interest(d1, d2, 'unseen');
  assert (r #>> '{rows,0,id}')::uuid = cold and (r->>'total')::int = 1, 'unseen';
  r := public.admin_job_insight(hot, d1, d2);
  assert r #>> '{sources,0,label}' = 'chatgpt' and (r #>> '{events,phone_click}')::int = 1 and (r->>'views_total')::int = 12, format('job %s', r);

  r := public.admin_seekers(d1, d2);
  assert r->'funnel' @> '{"applied":1,"answered":1,"interview":1,"hired":0,"resume":1}', format('seekers %s', r->'funnel');
  assert r #>> '{positions,0,label}' = 'kassir' and (r #>> '{positions,0,open}')::int = 1, format('positions %s', r->'positions');
  r := public.admin_employers(d1, d2);
  assert (r #>> '{rows,0,id}')::uuid = co and (r #>> '{rows,0,answered}')::int = 1 and (r #>> '{summary,own_jobs}')::int = 2, format('employers %s', r);
  r := public.admin_person(seeker);
  assert r->>'name' = 'Anvar' and r->'missing' ? 'skills' and jsonb_array_length(r->'timeline') >= 3, format('person %s', r);
  perform tests.superuser();
  assert exists (select 1 from public.admin_audit_log where action = 'view_person' and target_id = seeker::text), 'not audited';
end $$;
