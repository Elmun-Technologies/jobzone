-- AI screening agent (0123): the agent ends an interview, scoring runs hand
-- each waiting session to one run, three failed tries fall back to the test,
-- the cron calls the function only when something waits. Service role only.

do $$
declare
  company uuid := tests.employer('sa-boss@test.uz', 'Sa Market');
  a1 uuid := tests.user('sa-a1@test.uz');
  a2 uuid := tests.user('sa-a2@test.uz');
  a3 uuid := tests.user('sa-a3@test.uz');
  job uuid;
  app1 uuid; app2 uuid; app3 uuid;
  s1 uuid; s2 uuid; s3 uuid;
  got uuid[];
begin
  perform tests.superuser();
  job := tests.job(company, 'Kassir');
  insert into public.applications (job_id, applicant_id) values (job, a1) returning id into app1;
  insert into public.applications (job_id, applicant_id) values (job, a2) returning id into app2;
  insert into public.applications (job_id, applicant_id) values (job, a3) returning id into app3;
  insert into public.screening_sessions (application_id, job_id, seeker_id, track_code, status, test_score)
    values (app1, job, a1, 'retail_sales', 'interview', 80) returning id into s1;
  insert into public.screening_sessions (application_id, job_id, seeker_id, track_code, status, test_score)
    values (app2, job, a2, 'retail_sales', 'interview', 40) returning id into s2;
  insert into public.screening_sessions (application_id, job_id, seeker_id, track_code, status, test_score)
    values (app3, job, a3, 'retail_sales', 'testing', 60) returning id into s3;

  -- ── Service role only ────────────────────────────────────────────────────
  perform tests.login(a1);
  perform tests.fails(format('select public.screening_finish_interview(%L)', s1), 'permission denied');
  perform tests.fails('select public.screening_claim_scoring(5)', 'permission denied');
  perform tests.fails('select public.kick_screening_agent()', 'permission denied');

  -- ── Finishing an interview ───────────────────────────────────────────────
  perform set_config('role', 'service_role', true);
  assert public.screening_finish_interview(s1), 'interview not finished';
  assert not public.screening_finish_interview(s1), 'finished twice';
  assert not public.screening_finish_interview(s3), 'finished a session still in its test';
  perform tests.superuser();
  assert (select status from public.screening_sessions where id = s1) = 'scoring', 's1 not scoring';
  assert (select status from public.screening_sessions where id = s3) = 'testing', 's3 moved';

  -- ── Claiming: each session to one run ────────────────────────────────────
  perform set_config('role', 'service_role', true);
  perform public.screening_finish_interview(s2);
  got := array(select public.screening_claim_scoring(1));
  assert cardinality(got) = 1, 'limit ignored';
  got := got || array(select public.screening_claim_scoring(5));
  assert cardinality(got) = 2 and s1 = any(got) and s2 = any(got), 'not both claimed';
  assert cardinality(array(select public.screening_claim_scoring(5))) = 0, 'claimed twice';
  perform tests.superuser();
  assert (select scoring_attempts from public.screening_sessions where id = s1) = 1, 'attempt not counted';

  -- A run that died: its claim lapses after 10 minutes and the next run tries.
  update public.screening_sessions set scoring_claimed_at = now() - interval '11 minutes' where id = s1;
  perform set_config('role', 'service_role', true);
  got := array(select public.screening_claim_scoring(5));
  assert got = array[s1], 'lapsed claim not taken again';

  -- A scored session leaves the queue.
  perform public.screening_complete(s1, jsonb_build_object(
    'customer_service', jsonb_build_object('score', 4, 'evidence', 'x'),
    'selling',          jsonb_build_object('score', 4, 'evidence', 'x'),
    'cash_accuracy',    jsonb_build_object('score', 4, 'evidence', 'x'),
    'reliability',      jsonb_build_object('score', 4, 'evidence', 'x'),
    'conflict',         jsonb_build_object('score', 4, 'evidence', 'x')), 'ok', '{}');
  perform tests.superuser();
  update public.screening_sessions set scoring_claimed_at = now() - interval '11 minutes' where id = s1;
  perform set_config('role', 'service_role', true);
  assert cardinality(array(select public.screening_claim_scoring(5))) = 0, 'completed session claimed';

  -- ── Three failed tries: the test alone is the result ─────────────────────
  perform tests.superuser();
  update public.screening_sessions
     set scoring_attempts = 3, scoring_claimed_at = now() - interval '11 minutes'
   where id = s2;
  perform set_config('role', 'service_role', true);
  assert cardinality(array(select public.screening_claim_scoring(5))) = 0, 'claimed a fourth time';
  perform tests.superuser();
  assert (select status = 'completed' and overall = 40 and recommendation = 'weak'
                 and 'scoring_failed' = any(flags) and interview_score is null
            from public.screening_sessions where id = s2), 'no fallback to the test';

  -- ── The cron's call ──────────────────────────────────────────────────────
  delete from private.app_secrets where name in ('screening_agent_url', 'telegram_channel_post_url', 'edge_shared_secret');
  delete from net.http_request_queue;
  assert public.kick_screening_agent() is null, 'called with nothing waiting';
  update public.screening_sessions set status = 'interview' where id = s3;
  perform set_config('role', 'service_role', true);
  perform public.screening_finish_interview(s3);
  perform tests.superuser();
  assert public.kick_screening_agent() is null, 'called with no URL configured';
  insert into private.app_secrets (name, value) values
    ('telegram_channel_post_url', 'http://functions:9000/telegram-channel-post'),
    ('edge_shared_secret', 's3cret');
  assert public.kick_screening_agent() is not null, 'not called';
  assert (select url = 'http://functions:9000/screening-agent'
             and headers->>'x-edge-secret' = 's3cret'
             and body->>'action' = 'score'
             and timeout_milliseconds = 60000
            from net.http_request_queue), 'wrong call';
  insert into private.app_secrets (name, value) values ('screening_agent_url', 'https://api.example/functions/v1/screening-agent');
  delete from net.http_request_queue;
  perform public.kick_screening_agent();
  assert (select url from net.http_request_queue) = 'https://api.example/functions/v1/screening-agent',
    'explicit URL ignored';
  -- A session being scored right now is not a reason to call again.
  update public.screening_sessions set scoring_claimed_at = now() where id = s3;
  delete from net.http_request_queue;
  assert public.kick_screening_agent() is null, 'called while the only session is claimed';
end $$;
