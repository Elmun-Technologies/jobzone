-- Employer plan features (0117): cold-contact and invite limits, and the
-- applicant facets behind the filters and the screening sort.

do $$
declare
  company uuid := tests.employer('core-boss@test.uz', 'Core Ombor');
  boss uuid := tests.owner_of(company);
  company2 uuid := tests.employer('core-boss2@test.uz', 'Core Two');
  boss2 uuid := tests.owner_of(company2);
  applicant uuid := tests.user('core-applicant@test.uz');
  c1 uuid := tests.user('core-c1@test.uz');
  c2 uuid := tests.user('core-c2@test.uz');
  c3 uuid := tests.user('core-c3@test.uz');
  c4 uuid := tests.user('core-c4@test.uz');
  job uuid;
  conv uuid;
  r record;
begin
  perform tests.superuser();
  update public.profiles set role = 'employer' where id in (boss, boss2);
  -- These four seekers opted in to invitations. Exercise the plan limits.
  update public.profiles set is_open_to_work = true where id in (c1, c2, c3, c4);
  perform set_config('app.granting_verification', '1', true);
  update public.profiles set role = 'job_seeker', worker_verified_at = now(),
         experience_level = '3_5'
   where id = applicant;
  perform set_config('app.granting_verification', '', true);
  job := tests.job(company, 'Omborchi');
  update public.jobs
     set posted_at = now() - interval '3 days',
         screening_questions = '[{"id":"q1","label":"Guvohnoma bormi?","type":"yesno","required":false},
                                 {"id":"q2","label":"Tajriba","type":"text","required":false}]'::jsonb
   where id = job;
  insert into public.experiences (profile_id, title, company_name)
  values (applicant, 'Omborchi', 'Eski ombor');

  -- The logs are closed to clients.
  perform tests.login(boss);
  perform tests.fails($q$select 1 from public.candidate_contact_log$q$, 'permission denied');
  perform tests.fails($q$select 1 from public.candidate_invite_log$q$, 'permission denied');

  -- An application with one "yes" and one text answer.
  perform tests.login(applicant);
  insert into public.applications (job_id, applicant_id, answers)
  values (job, applicant, '{"q1": true, "q2": "3 yil"}');

  -- ── Switched off: no limits, facets for every owner ─────────────────────
  perform tests.login(boss);
  select * into r from public.job_applicant_facets(job);
  assert r.applicant_id = applicant and r.worker_verified and r.experience_count = 1
     and r.experience_level = '3_5' and r.screening_score = 3,
    format('facets %s', row_to_json(r));
  perform tests.login(boss2);
  perform tests.fails(format($q$select * from public.job_applicant_facets(%L)$q$, job),
    'not authorized');

  -- ── Switched on: the free plan ──────────────────────────────────────────
  perform tests.superuser();
  update public.platform_settings
     set value = value || '{"enabled": true}'::jsonb
   where key = 'subscriptions';
  assert (select entitlements -> 'candidate_invites' from public.subscription_plans
           where code = 'employer_free') = '3'::jsonb, 'the free plan has no invites';

  perform tests.login(boss);
  perform tests.fails(format($q$select * from public.job_applicant_facets(%L)$q$, job),
    'entitlement_required');

  -- An applicant is never a cold contact.
  conv := public.get_or_create_direct_conversation(applicant);
  -- Three cold contacts fit, the fourth does not; reopening one is free.
  perform public.get_or_create_direct_conversation(c1);
  perform public.get_or_create_direct_conversation(c2);
  perform public.get_or_create_direct_conversation(c3);
  perform tests.fails(format($q$select public.get_or_create_direct_conversation(%L)$q$, c4),
    'candidate_contact_limit');
  perform public.get_or_create_direct_conversation(c1);
  select * into r from public.my_employer_quota() where key = 'candidate_contacts';
  assert r.used = 3 and r.quota = 3, format('contacts %s', row_to_json(r));

  -- A seeker writing to anyone is not limited.
  perform tests.login(c4);
  perform public.get_or_create_direct_conversation(boss2);

  -- Invites: 3 a month on the free plan; a repeat invite is free.
  perform tests.login(boss);
  perform public.invite_candidate(job, c1);
  perform public.invite_candidate(job, c2);
  perform public.invite_candidate(job, c3);
  perform public.invite_candidate(job, c1);
  perform tests.fails(format($q$select public.invite_candidate(%L, %L)$q$, job, c4),
    'candidate_invite_limit');
  select * into r from public.my_employer_quota() where key = 'candidate_invites';
  assert r.used = 3 and r.quota = 3, format('invites %s', row_to_json(r));

  -- ── Start: filters without the limit problem, score included ────────────
  perform tests.superuser();
  perform public._grant_subscription(boss, 'employer_start', 'admin', null, 30);
  perform tests.login(boss);
  select * into r from public.job_applicant_facets(job);
  assert r.screening_score = 3, 'Start has no screening score';
  perform public.get_or_create_direct_conversation(c4);   -- 20 a month now
  perform public.invite_candidate(job, c4);

  -- Pro: no limit at all.
  perform tests.superuser();
  perform public._grant_subscription(boss2, 'employer_pro', 'admin', null, 30);
  perform tests.login(boss2);
  assert (select quota from public.my_employer_quota() where key = 'candidate_contacts') is null,
    'Pro has a contact limit';
end $$;
