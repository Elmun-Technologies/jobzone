-- 0155: the general track, the reasoning block, the vacancy's requirements and
-- the fit that caps a recommendation.
do $$
declare
  company uuid := tests.employer('fit-boss@test.uz', 'Fit Co');
  boss    uuid := tests.owner_of(company);
  a1 uuid := tests.user('fit-a1@test.uz');
  a2 uuid := tests.user('fit-a2@test.uz');
  job uuid; app uuid; sess uuid; key_ int[]; r jsonb; req jsonb; i int := 0;
  scores jsonb := '{"job_knowledge":{"score":5},"experience":{"score":5},"problem_solving":{"score":5},"reliability":{"score":5},"teamwork":{"score":5}}';
begin
  perform tests.superuser();
  update public.profiles set role = 'employer' where id = boss;
  update public.platform_settings set value = value || '{"enabled": true}' where key = 'ai_screening';
  job := tests.job(company, 'Haydovchi');
  update public.jobs set skills_required = array['Isuzu haydash', ' '], driver_licenses = '{C,B}', night_shift = true,
         languages = '[{"code":"ru","level":"b1_b2"}]', schedule_pattern = '5_2',
         age_min = 20, age_max = 35, preferred_gender = 'male' where id = job;

  -- The bank: the same questions in both languages, all of them answerable.
  assert (select count(*) from public.screening_test_items where track_code = 'reasoning' and lang = 'uz') = 20
     and (select count(*) from public.screening_test_items where track_code = 'reasoning' and lang = 'ru') = 20, 'bank';
  perform tests.login(boss);
  perform tests.fails(format($q$select public.set_job_screening(%L, 'reasoning')$q$, job), 'unknown_track');
  perform public.set_job_screening(job, 'general');
  assert (select bool_and(c ->> 'kind' in ('hard', 'soft'))
            from public.screening_tracks_public() t, jsonb_array_elements(t.competencies) c), 'a competency has no kind';

  -- Requirements: the stated ones, never age or sex.
  perform tests.superuser();
  req := public._job_requirements(job);
  assert req = '[{"type":"skill","value":"Isuzu haydash"},{"type":"license","value":"B, C"},
                 {"type":"language","value":"ru b1_b2"},{"type":"night_shift","value":"yes"},
                 {"type":"schedule","value":"5_2"}]'::jsonb, format('requirements %s', req);

  foreach r in array array['{"met":"no"}', '{"met":"yes"}']::jsonb[] loop
    i := i + 1;
    perform tests.login(case i when 1 then a1 else a2 end);
    insert into public.applications (job_id, applicant_id) values (job, case i when 1 then a1 else a2 end) returning id into app;
    r := r || '{"type":"license","value":"B, C","evidence":"x","junk":1}';
    assert (public.my_screening(app) ->> 'test_size')::int = 8 and (public.my_screening(app) ->> 'test_minutes')::int = 11, 'size';
    assert jsonb_array_length(public.screening_start(app, 'ru') -> 'test' -> 'items') = 8, 'eight reasoning questions';
    perform tests.superuser();
    select s.id, s.test_key into sess, key_ from public.screening_sessions s where s.application_id = app;
    perform tests.login(case i when 1 then a1 else a2 end);
    perform tests.fails(format('select public.screening_save_fit(%L, ''[]'')', sess), 'permission denied');
    perform public.screening_submit_test(app, key_);

    perform set_config('role', 'service_role', true);
    assert public.screening_agent_context(sess) -> 'requirements' = req, 'the agent gets the requirements';
    perform tests.fails(format('select public.screening_save_fit(%L, ''{}'')', sess), 'bad_fit');
    perform public.screening_save_fit(sess, jsonb_build_array(r));
    perform public.screening_complete(sess, scores, 'ok');
    perform tests.fails(format('select public.screening_save_fit(%L, ''[]'')', sess), 'screening_not_open');

    perform tests.login(boss);
    r := public.screening_detail(app);
    assert (r ->> 'overall')::int = 100, 'overall';
    assert r ->> 'recommendation' = case i when 1 then 'consider' else 'strong' end, format('capped %s', r ->> 'recommendation');
    assert not (r #> '{fit,0}' ? 'junk') and r #>> '{fit,0,met}' = case i when 1 then 'no' else 'yes' end, 'fit';
    assert (select bool_and(t ->> 'competency' = 'reasoning') from jsonb_array_elements(r -> 'test') t), 'reasoning marked';
    perform tests.login(case i when 1 then a1 else a2 end);
    assert not (public.my_screening(app) ? 'fit'), 'the candidate sees the fit';
  end loop;
  -- Only the one without an unmet requirement is told of as strong.
  perform tests.superuser();
  assert (select count(*) from public.notifications n where n.recipient_id = boss and n.data ->> 'event' = 'screening_strong') = 1,
    'strong notices';
end $$;
