-- AI screening (0121): closed tables, the switch, the employer's toggle, the
-- candidate's test (graded server side, answers never served), the agent's
-- service-only verdict, the computed ranking, quota and packs, time limits.

do $$
declare
  company  uuid := tests.employer('scr-boss@test.uz', 'Scr Market');
  boss     uuid := tests.owner_of(company);
  company2 uuid := tests.employer('scr-boss2@test.uz', 'Scr Two');
  boss2    uuid := tests.owner_of(company2);
  a1 uuid := tests.user('scr-a1@test.uz');
  a2 uuid := tests.user('scr-a2@test.uz');
  a3 uuid := tests.user('scr-a3@test.uz');
  a4 uuid := tests.user('scr-a4@test.uz');
  a5 uuid := tests.user('scr-a5@test.uz');
  admin uuid := tests.user('scr-admin@test.uz');
  job  uuid;
  job2 uuid;
  app1 uuid; app3 uuid; app4 uuid; app5 uuid;
  sess uuid;
  r    jsonb;
  k_ans int[];
  wrong int[];
  row  record;
begin
  perform tests.superuser();
  update public.profiles set role = 'employer' where id in (boss, boss2);
  update public.profiles set full_name = 'Dilnoza' where id = a1;
  job := tests.job(company, 'Kassir');
  job2 := tests.job(company2, 'Operator');

  -- ── Closed tables, public track list without rubric ─────────────────────
  perform tests.login(a1);
  perform tests.fails($q$select 1 from public.screening_sessions$q$, 'permission denied');
  perform tests.fails($q$select 1 from public.screening_test_items$q$, 'permission denied');
  perform tests.fails($q$select 1 from public.screening_tracks$q$, 'permission denied');
  perform tests.fails($q$select 1 from public.job_screening$q$, 'permission denied');
  perform tests.fails($q$select 1 from public.screening_usage_log$q$, 'permission denied');
  assert (select count(*) from public.screening_tracks_public()) = 3, 'three tracks';
  assert not exists (
    select 1 from public.screening_tracks_public() t, jsonb_array_elements(t.competencies) c
     where c ? 'rubric'), 'the rubric leaked';

  -- The agent's functions are not the client's.
  assert not has_function_privilege('authenticated',
    'public.screening_record_turn(uuid, text, text)', 'execute'), 'record_turn is open';
  assert not has_function_privilege('authenticated',
    'public.screening_complete(uuid, jsonb, text, text[])', 'execute'), 'complete is open';
  assert not has_function_privilege('authenticated',
    'public.screening_agent_context(uuid)', 'execute'), 'agent context is open';

  -- ── Switched off: nothing turns on, applying makes no session ───────────
  perform tests.login(boss);
  perform tests.fails(format($q$select public.set_job_screening(%L, 'retail_sales')$q$, job),
    'ai_screening_disabled');

  -- ── Switched on ─────────────────────────────────────────────────────────
  perform tests.superuser();
  update public.platform_settings set value = value || '{"enabled": true}' where key = 'ai_screening';

  perform tests.login(boss2);
  perform tests.fails(format($q$select public.set_job_screening(%L, 'retail_sales')$q$, job),
    'not authorized');
  perform tests.login(boss);
  perform tests.fails(format($q$select public.set_job_screening(%L, 'nope')$q$, job), 'unknown_track');
  perform public.set_job_screening(job, 'retail_sales', true, 2);
  select * into row from public.job_screening_config(job);
  assert row.track_code = 'retail_sales' and row.enabled and row.shortlist_size = 2, 'config';

  -- Applying opens a session.
  perform tests.login(a1);
  insert into public.applications (job_id, applicant_id) values (job, a1) returning id into app1;
  r := public.my_screening(app1);
  assert r ->> 'status' = 'invited' and r -> 'test' = 'null'::jsonb, format('invited %s', r);

  -- Someone else's session is not theirs.
  perform tests.login(a2);
  perform tests.fails(format($q$select public.my_screening(%L)$q$, app1), 'not authorized');
  perform tests.fails(format($q$select public.screening_start(%L)$q$, app1), 'not authorized');
  perform tests.login(boss);
  perform tests.fails(format($q$select public.my_screening(%L)$q$, app1), 'not authorized');

  -- Consent: the test starts in Russian, 8 items, no answers served.
  perform tests.login(a1);
  r := public.screening_start(app1, 'ru');
  assert r ->> 'status' = 'testing' and r ->> 'lang' = 'ru', format('testing %s', r);
  assert jsonb_array_length(r -> 'test' -> 'items') = 13, 'eight of the trade and five of reasoning (0155)';
  assert not ((r -> 'test' -> 'items' -> 0) ? 'correct') and not ((r -> 'test' -> 'items' -> 0) ? 'id'),
    'an item carries its answer or id';
  assert (r -> 'test' -> 'items' -> 0 ->> 'prompt') ~ '[а-яА-Я]', 'not the Russian bank';
  perform tests.fails(format($q$select public.screening_start(%L)$q$, app1), 'screening_not_open');

  -- Grading: a wrong-length answer is refused; the right answers score 100
  -- and the interview opens (pilot month, subscriptions off).
  perform tests.superuser();
  select s.id, s.test_key into sess, k_ans from public.screening_sessions s where s.application_id = app1;
  perform tests.login(a1);
  perform tests.fails(format($q$select public.screening_submit_test(%L, '{0}')$q$, app1), 'answers_mismatch');
  r := public.screening_submit_test(app1, k_ans);
  assert r ->> 'status' = 'interview', format('interview %s', r);
  assert not (r ? 'test_score'), 'the candidate sees a score';
  perform tests.fails(format($q$select public.screening_submit_test(%L, %L)$q$, app1, k_ans), 'screening_not_open');
  perform tests.superuser();
  assert (select test_score from public.screening_sessions where id = sess) = 100, 'test score';
  assert (select source from public.screening_usage_log where session_id = sess) = 'plan', 'counted on the month';

  -- ── The agent (service role) ────────────────────────────────────────────
  perform set_config('role', 'service_role', true);
  assert (public.screening_agent_context(sess) -> 'track' -> 'guide' -> 0 ->> 'question') ~ '[а-яА-Я]',
    'the guide is not in the session language';
  perform public.screening_record_turn(sess, 'agent', 'Расскажите о случае...');
  assert public.screening_record_turn(sess, 'candidate', 'Однажды покупатель...') = 2, 'two turns';
  perform tests.fails(format($q$select public.screening_record_turn(%L, 'admin', 'x')$q$, sess), 'bad_role');
  perform tests.fails(format($q$select public.screening_complete(%L, '{"customer_service": {"score": 4}}', 's')$q$, sess),
    'bad_scores');
  perform tests.fails(format($q$select public.screening_complete(%L, %L, 's')$q$, sess,
    '{"customer_service": {"score": 6}, "selling": {"score": 4}, "cash_accuracy": {"score": 4},
      "reliability": {"score": 4}, "conflict": {"score": 4}}'), 'bad_scores');
  r := public.screening_complete(sess,
    '{"customer_service": {"score": 4, "evidence": "Aniq misol"}, "selling": {"score": 4},
      "cash_accuracy": {"score": 4}, "reliability": {"score": 4}, "conflict": {"score": 4}}',
    'Yaxshi nomzod', '{inconsistent_dates, "Bad Flag"}');
  -- interview (4−1)/4 = 75, overall 0.7·75 + 0.3·100 = 82.5 → 83
  assert (r ->> 'overall')::int = 83 and r ->> 'recommendation' = 'strong', format('verdict %s', r);
  perform tests.superuser();
  select * into row from public.screening_sessions where id = sess;
  assert row.status = 'completed' and row.interview_score = 75
     and row.flags = '{inconsistent_dates}', format('stored %s', row_to_json(row));

  -- The candidate still sees no score.
  perform tests.login(a1);
  r := public.my_screening(app1);
  assert r ->> 'status' = 'completed' and not (r ? 'overall') and not (r ? 'scores'), 'scores leaked to the candidate';

  -- ── The employer's results ──────────────────────────────────────────────
  perform tests.login(boss);
  select * into row from public.job_screening_results(job);
  assert row.application_id = app1 and row.full_name = 'Dilnoza' and row.overall = 83
     and row.rank = 1 and row.shortlisted, format('results %s', row_to_json(row));
  r := public.screening_detail(app1);
  assert jsonb_array_length(r -> 'test') = 13 and (r -> 'test' -> 0) ? 'correct'
     and jsonb_array_length(r -> 'transcript') = 2, 'detail';
  perform tests.login(boss2);
  perform tests.fails(format($q$select * from public.job_screening_results(%L)$q$, job), 'not authorized');
  perform tests.fails(format($q$select public.screening_detail(%L)$q$, app1), 'not authorized');
  perform tests.login(a1);
  perform tests.fails(format($q$select * from public.job_screening_results(%L)$q$, job), 'not authorized');
  perform tests.fails(format($q$select public.screening_detail(%L)$q$, app1), 'not authorized');

  -- ── Quota: the month runs out, the test alone is the result ─────────────
  perform tests.login(admin, true);
  perform tests.fails($q$select public.admin_set_ai_screening(null, -1)$q$, 'bad_pilot_monthly');
  perform tests.fails($q$select public.admin_set_ai_screening(null, null, '{"10": "x"}')$q$, 'bad_packs');
  perform public.admin_set_ai_screening(null, 1);
  perform tests.login(a3);
  insert into public.applications (job_id, applicant_id) values (job, a3) returning id into app3;
  perform public.screening_start(app3);
  perform tests.superuser();
  select s.test_key into k_ans from public.screening_sessions s where s.application_id = app3;
  wrong := array(select (k + 1) % 4 from unnest(k_ans) k);
  perform tests.login(a3);
  r := public.screening_submit_test(app3, wrong);
  assert r ->> 'status' = 'completed', format('no quota %s', r);
  perform tests.superuser();
  select * into row from public.screening_sessions where application_id = app3;
  assert row.flags = '{no_interview_quota}' and row.test_score = 0 and row.overall = 0
     and row.recommendation = 'weak', format('test only %s', row_to_json(row));
  perform tests.login(boss);
  r := public.my_screening_quota();
  assert (r ->> 'monthly_limit')::int = 1 and (r ->> 'used')::int = 1
     and (r ->> 'pack_balance')::int = 0, format('quota %s', r);
  -- A weak result is never shortlisted, whatever its rank.
  assert (select count(*) from public.job_screening_results(job) where shortlisted) = 1, 'weak shortlisted';

  -- ── Packs from the Hamyon ───────────────────────────────────────────────
  perform tests.fails($q$select public.buy_screening_pack(10)$q$, 'insufficient_funds');
  perform tests.fails($q$select public.buy_screening_pack(7)$q$, 'unknown_pack');
  perform tests.superuser();
  insert into public.wallet_transactions (company_id, kind, amount_uzs, status, completed_at)
  values (company, 'topup', 60000, 'completed', now());
  perform tests.login(boss);
  assert public.buy_screening_pack(10) = 10, 'pack balance';
  perform tests.superuser();
  assert (select sum(amount_uzs) from public.wallet_transactions where company_id = company) = 10000,
    'the pack was not charged';

  perform tests.login(a4);
  insert into public.applications (job_id, applicant_id) values (job, a4) returning id into app4;
  perform public.screening_start(app4);
  perform tests.superuser();
  select s.id, s.test_key into sess, k_ans from public.screening_sessions s where s.application_id = app4;
  perform tests.login(a4);
  assert public.screening_submit_test(app4, k_ans) ->> 'status' = 'interview', 'the pack did not open the interview';
  perform tests.superuser();
  assert (select source from public.screening_usage_log where session_id = sess) = 'pack', 'not from the pack';
  perform tests.login(boss);
  assert (public.my_screening_quota() ->> 'pack_balance')::int = 9, 'pack not spent';

  -- ── Declining, and time limits ──────────────────────────────────────────
  perform tests.login(a5);
  insert into public.applications (job_id, applicant_id) values (job, a5) returning id into app5;
  perform public.screening_decline(app5);
  assert public.my_screening(app5) ->> 'status' = 'declined', 'declined';

  perform tests.login(a2);
  insert into public.applications (job_id, applicant_id) values (job, a2);
  perform tests.superuser();
  update public.screening_sessions set expires_at = now() - interval '1 minute'
   where seeker_id = a2;
  update public.screening_sessions set updated_at = now() - interval '25 hours'
   where id = sess;
  perform set_config('role', 'service_role', true);
  assert public.expire_screening_sessions() = 2, 'two sessions timed out';
  perform tests.superuser();
  assert (select status from public.screening_sessions where seeker_id = a2) = 'expired', 'invite not expired';
  -- An interview with no candidate turn just expires.
  assert (select status from public.screening_sessions where id = sess) = 'expired', 'idle interview';

  -- ── With subscriptions on, the free plan needs a pack ───────────────────
  update public.platform_settings set value = value || '{"enabled": true}' where key = 'subscriptions';
  perform tests.login(boss2);
  perform tests.fails(format($q$select public.set_job_screening(%L, 'call_center')$q$, job2),
    'entitlement_required');
  -- Turning it off never needs anything.
  perform public.set_job_screening(job2, 'call_center', false);
  -- boss has packs left, so the free plan can still screen.
  perform tests.login(boss);
  perform public.set_job_screening(job, 'retail_sales', true, 5);
end $$;
