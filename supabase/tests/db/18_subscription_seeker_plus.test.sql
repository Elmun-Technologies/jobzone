-- Seeker plan features (0119): daily vs instant alerts, résumé priority,
-- premium collections, résumé broadcast and worker-verification requests.

do $$
declare
  company uuid := tests.employer('splus-boss@test.uz', 'Splus Ombor');
  boss uuid := tests.owner_of(company);
  free_s uuid := tests.user('splus-free@test.uz');
  pro_s uuid := tests.user('splus-pro@test.uz');
  admin_u uuid := tests.user('splus-admin@test.uz');
  j1 uuid; j2 uuid; j3 uuid; jq uuid;
  ss_free uuid; ss_pro uuid;
  r record;
  res jsonb;
  ids uuid[];
begin
  perform tests.superuser();
  update public.profiles set role = 'employer' where id = boss;
  update public.profiles
     set role = 'job_seeker', is_open_to_work = true, city = 'Toshkent',
         headline = 'Omborchi', desired_positions = array['Omborchi']
   where id in (free_s, pro_s);
  j1 := tests.job(company, 'Omborchi');
  j2 := tests.job(company, 'Omborchi yordamchisi');
  j3 := tests.job(company, 'Katta omborchi');
  jq := tests.job(company, 'Omborchi (savolli)');
  update public.jobs set posted_at = now() - interval '3 days',
         salary_min = 2000000, salary_max = 3000000
   where id in (j1, j2, j3, jq);
  update public.jobs set salary_max = 9000000, driver_licenses = array['B']
   where id = j1;
  update public.jobs
     set screening_questions = '[{"id":"q1","label":"Tajriba?","type":"text","required":true}]'::jsonb
   where id = jq;

  -- Logs and the request table are closed to clients.
  perform tests.login(free_s);
  perform tests.fails($q$select 1 from public.resume_broadcast_log$q$, 'permission denied');
  perform tests.fails($q$select 1 from public.worker_verification_requests$q$, 'permission denied');

  -- ── Switched off: collections open, broadcast open ──────────────────────
  ids := array(select public.premium_collection_jobs('high_pay'));
  assert ids = array[j1], format('high pay %s', ids);
  ids := array(select public.premium_collection_jobs('drivers'));
  assert ids = array[j1], format('drivers %s', ids);
  perform tests.fails($q$select public.premium_collection_jobs('nope')$q$, 'unknown_collection');
  perform tests.anon();
  perform tests.fails($q$select public.premium_collection_jobs('drivers')$q$, 'permission denied');

  -- ── Switched on ─────────────────────────────────────────────────────────
  perform tests.superuser();
  update public.platform_settings
     set value = value || '{"enabled": true}'::jsonb
   where key = 'subscriptions';
  perform public._grant_subscription(pro_s, 'seeker_pro', 'admin', null, 30);

  -- Free: no collections, no broadcast.
  perform tests.login(free_s);
  perform tests.fails($q$select public.premium_collection_jobs('drivers')$q$,
    'entitlement_required');
  perform tests.fails($q$select public.broadcast_resume(3)$q$, 'entitlement_required');
  select * into r from public.my_resume_broadcast_quota();
  assert not r.available, 'free broadcast available';

  -- Pro: broadcast sends to matching vacancies, skipping the one with a
  -- required screening question, and counts what went.
  perform tests.login(pro_s);
  assert (select count(*) from public.premium_collection_jobs('high_pay')) = 1, 'pro collection';
  res := public.broadcast_resume(10);
  assert (res ->> 'sent')::int = 3, format('broadcast %s', res);
  assert (res ->> 'remaining')::int = 17, format('remaining %s', res);
  assert not exists (select 1 from public.applications
                      where applicant_id = pro_s and job_id = jq), 'screening job applied';
  select * into r from public.my_resume_broadcast_quota();
  assert r.used = 3 and r.quota = 20 and r.available, format('quota %s', row_to_json(r));
  -- Fill the month (17 more logged sends) and see the refusal.
  perform tests.superuser();
  for i in 1..17 loop
    declare jn uuid; an uuid;
    begin
      jn := tests.job(company, 'Boshqa ish ' || i);
      perform tests.superuser();
      insert into public.applications (job_id, applicant_id) values (jn, pro_s)
      returning id into an;
      insert into public.resume_broadcast_log (application_id, profile_id) values (an, pro_s);
    end;
  end loop;
  perform tests.login(pro_s);
  perform tests.fails($q$select public.broadcast_resume(1)$q$, 'resume_broadcast_limit');

  -- Résumé priority: equal match, the Pro seeker comes first.
  perform tests.superuser();
  delete from public.applications where applicant_id in (free_s, pro_s) and job_id = j2;
  perform tests.login(boss);
  select array_agg(id order by ord) into ids
    from (select id, row_number() over () as ord
            from public.recommended_candidates(j2)) x;
  assert ids[1] = pro_s and free_s = any (ids), format('priority order %s', ids);

  -- Instant alerts: a Pro search fires now; a free search waits for its day.
  perform tests.superuser();
  insert into public.saved_searches (profile_id, name, keywords, last_alerted_at)
  values (free_s, 'Ombor', 'Omborchi', now() - interval '2 hours')
  returning id into ss_free;
  insert into public.saved_searches (profile_id, name, keywords, last_alerted_at)
  values (pro_s, 'Ombor', 'Omborchi', now() - interval '2 hours')
  returning id into ss_pro;
  -- Both seekers can still apply to j2. Pro already applied to j3 via broadcast.
  update public.jobs set posted_at = now() - interval '1 hour' where id in (j2, j3);
  perform public.run_saved_search_alerts();
  assert exists (select 1 from public.notifications
                  where recipient_id = pro_s and type = 'job_match'
                    and (data ->> 'job_id')::uuid = j2), 'pro alert missing';
  assert not exists (select 1 from public.notifications
                      where recipient_id = pro_s and type = 'job_match'
                        and (data ->> 'job_id')::uuid = j3), 'alert after applying';
  assert not exists (select 1 from public.notifications
                      where recipient_id = free_s and type = 'job_match'), 'free alerted early';
  assert (select last_alerted_at from public.saved_searches where id = ss_free)
         < now() - interval '1 hour', 'free watermark moved';
  -- A day later the free search catches up with the same vacancy.
  update public.saved_searches set last_alerted_at = now() - interval '25 hours'
   where id = ss_free;
  perform public.run_saved_search_alerts();
  assert exists (select 1 from public.notifications
                  where recipient_id = free_s and type = 'job_match'
                    and (data ->> 'job_id')::uuid = j2), 'free daily alert missing';

  -- Verification requests: Pro is prioritised; the admin decides.
  perform tests.login(free_s);
  assert public.request_worker_verification() = 'pending', 'free request';
  perform tests.login(pro_s);
  assert public.request_worker_verification() = 'pending', 'pro request';
  assert (select priority from public.my_worker_verification()), 'pro priority';
  perform tests.fails($q$select * from public.admin_worker_verification_queue()$q$,
    'not authorized');
  perform tests.login(admin_u, admin => true);
  select array_agg(profile_id order by ord) into ids
    from (select profile_id, row_number() over () as ord
            from public.admin_worker_verification_queue()) q;
  assert ids = array[pro_s, free_s], format('queue %s', ids);
  perform public.admin_decide_worker_verification(pro_s, true, null);
  perform public.admin_decide_worker_verification(free_s, false, 'Hujjat oʻqilmaydi');
  perform tests.fails(format($q$select public.admin_decide_worker_verification(%L, true)$q$, free_s),
    'no_pending_request');
  perform tests.superuser();
  assert (select worker_verified_at from public.profiles where id = pro_s) is not null,
    'approved not verified';
  perform tests.login(free_s);
  select * into r from public.my_worker_verification();
  assert r.status = 'rejected' and r.note = 'Hujjat oʻqilmaydi', format('mine %s', row_to_json(r));
  assert public.request_worker_verification() = 'pending', 're-request';
end $$;
