-- AI screening notices (0125): the candidate is invited, the employer hears
-- of a strong result only, the caller lists their own sessions.

do $$
declare
  company uuid := tests.employer('sn-boss@test.uz', 'Sn Market');
  boss    uuid := tests.owner_of(company);
  a1 uuid := tests.user('sn-a1@test.uz');
  a2 uuid := tests.user('sn-a2@test.uz');
  admin uuid := tests.user('sn-admin@test.uz');
  job uuid;
  app1 uuid; app2 uuid;
  s1 uuid; s2 uuid;
  n record;
  r jsonb;
  good jsonb := jsonb_build_object(
    'customer_service', jsonb_build_object('score', 5, 'evidence', 'x'),
    'selling',          jsonb_build_object('score', 5, 'evidence', 'x'),
    'cash_accuracy',    jsonb_build_object('score', 5, 'evidence', 'x'),
    'reliability',      jsonb_build_object('score', 5, 'evidence', 'x'),
    'conflict',         jsonb_build_object('score', 5, 'evidence', 'x'));
  poor jsonb := jsonb_build_object(
    'customer_service', jsonb_build_object('score', 2, 'evidence', 'x'),
    'selling',          jsonb_build_object('score', 2, 'evidence', 'x'),
    'cash_accuracy',    jsonb_build_object('score', 2, 'evidence', 'x'),
    'reliability',      jsonb_build_object('score', 2, 'evidence', 'x'),
    'conflict',         jsonb_build_object('score', 2, 'evidence', 'x'));
begin
  perform tests.superuser();
  update public.profiles set role = 'employer' where id = boss;
  update public.profiles set full_name = 'Dilnoza' where id = a1;
  job := tests.job(company, 'Kassir');
  perform tests.login(admin, admin => true);
  perform public.admin_set_ai_screening(true, null, null);
  perform tests.login(boss);
  perform public.set_job_screening(job, 'retail_sales', true, 5);

  -- ── Applying raises the invitation, addressed to the candidate ───────────
  perform tests.login(a1);
  insert into public.applications (job_id, applicant_id) values (job, a1) returning id into app1;
  perform tests.login(a2);
  insert into public.applications (job_id, applicant_id) values (job, a2) returning id into app2;
  perform tests.superuser();
  select * into n from public.notifications
   where recipient_id = a1 and data->>'event' = 'screening_invite';
  assert n.id is not null, 'no invitation';
  assert n.type = 'system' and n.data->>'application_id' = app1::text
     and n.data->>'job_id' = job::text and n.data->>'job_title' = 'Kassir', 'invitation payload';
  assert n.body like '%Kassir%', 'invitation body';
  assert (select count(*) from public.notifications
           where data->>'event' = 'screening_invite' and recipient_id = a2) = 1, 'a2 not invited once';

  -- ── The caller's sessions; nobody else's ─────────────────────────────────
  perform tests.login(a1);
  assert (select count(*) from public.my_screenings()) = 1, 'own sessions';
  assert (select application_id = app1 and status = 'invited' from public.my_screenings()), 'own session row';
  r := public.my_screening(app1);
  assert r->>'job_title' = 'Kassir' and r->>'company_name' = 'Sn Market', 'page does not name the vacancy';
  assert not (r ? 'overall') and not (r ? 'test_score'), 'a score leaked';
  perform tests.login(boss);
  assert (select count(*) from public.my_screenings()) = 0, 'employer sees candidate sessions';
  perform tests.anon();
  perform tests.fails('select * from public.my_screenings()', 'permission denied');

  -- ── Only a strong result reaches the employer ────────────────────────────
  perform tests.superuser();
  select id into s1 from public.screening_sessions where application_id = app1;
  select id into s2 from public.screening_sessions where application_id = app2;
  update public.screening_sessions set status = 'interview', test_score = 100 where id in (s1, s2);
  assert not exists (select 1 from public.notifications where data->>'event' = 'screening_strong'),
    'a status change alone notified';
  perform set_config('role', 'service_role', true);
  perform public.screening_complete(s1, good, 'ok', '{}');
  perform public.screening_complete(s2, poor, 'ok', '{}');
  perform tests.superuser();
  assert (select count(*) from public.notifications where data->>'event' = 'screening_strong') = 1,
    'not exactly one strong notice';
  select * into n from public.notifications where data->>'event' = 'screening_strong';
  assert n.recipient_id = boss and n.type = 'system'
     and n.data->>'application_id' = app1::text and n.data->>'job_id' = job::text
     and n.data->>'applicant_name' = 'Dilnoza' and n.data->>'job_title' = 'Kassir', 'strong notice payload';
  -- A later touch of a completed session does not notify again.
  update public.screening_sessions set status = 'completed' where id = s1;
  assert (select count(*) from public.notifications where data->>'event' = 'screening_strong') = 1,
    'notified twice';
end $$;
