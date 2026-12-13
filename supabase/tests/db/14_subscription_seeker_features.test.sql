-- Seeker plan features (0115): the saved-search limit, application priority
-- stamped by the database, and résumé views logged by employers and read
-- only by entitled seekers.

do $$
declare
  company uuid := tests.employer('views-boss@test.uz', 'Koʻrish Ombor');
  boss uuid := tests.owner_of(company);
  company2 uuid := tests.employer('views-boss2@test.uz', 'Ikkinchi Co');
  boss2 uuid := tests.owner_of(company2);
  free_seeker uuid := tests.user('free-seeker@test.uz');
  plus_seeker uuid := tests.user('plus-seeker@test.uz');
  job1 uuid;
  job2 uuid;
  app uuid;
  r record;
begin
  perform tests.superuser();
  update public.profiles set role = 'employer' where id in (boss, boss2);
  job1 := tests.job(company, 'Omborchi');
  job2 := tests.job(company, 'Haydovchi');
  -- Out of any early-access window, so only priority is under test here.
  update public.jobs set posted_at = now() - interval '3 days' where id in (job1, job2);

  -- ── Nobody reads or writes the views table directly ──────────────────────
  perform tests.anon();
  perform tests.fails($q$select 1 from public.resume_views$q$, 'permission denied');
  perform tests.fails($q$select public.log_resume_view(gen_random_uuid())$q$, 'permission denied');
  perform tests.login(free_seeker);
  perform tests.fails($q$select 1 from public.resume_views$q$, 'permission denied');
  perform tests.fails(format(
    $q$insert into public.resume_views (profile_id, company_id) values (%L, %L)$q$,
    free_seeker, company), 'permission denied');
  perform tests.fails(format(
    $q$select public.user_entitlement_limit(%L, 'saved_searches')$q$, free_seeker),
    'permission denied');

  -- ── Switched off: nothing is limited, nothing is marked ──────────────────
  insert into public.saved_searches (profile_id, name, keywords) values
    (free_seeker, 'a', 'omborchi'), (free_seeker, 'b', 'omborchi'), (free_seeker, 'c', 'omborchi');
  assert (select quota from public.my_saved_search_quota()) is null,
    'a limit applies while subscriptions are off';
  insert into public.applications (job_id, applicant_id, priority)
    values (job1, free_seeker, true) returning id into app;
  assert not (select priority from public.applications where id = app),
    'a client marked its own application priority';

  -- Views are logged even while switched off, and everyone reads the list.
  perform tests.login(boss);
  perform public.log_resume_view(free_seeker);
  perform tests.login(free_seeker);
  assert public.my_resume_view_count() = 1, 'the view was not counted';
  assert tests.count('select 1 from public.my_resume_views()') = 1,
    'the list is refused while subscriptions are off';

  -- ── Switched on ─────────────────────────────────────────────────────────
  perform tests.superuser();
  update public.platform_settings
     set value = value || '{"enabled": true}'::jsonb
   where key = 'subscriptions';
  perform public._grant_subscription(plus_seeker, 'seeker_plus', 'admin', null, 30);

  -- Saved searches: the free plan keeps 2; the three saved earlier stay.
  perform tests.login(free_seeker);
  select * into r from public.my_saved_search_quota();
  assert r.used = 3 and r.quota = 2, format('quota %s / %s', r.used, r.quota);
  perform tests.fails(format(
    $q$insert into public.saved_searches (profile_id, name, keywords) values (%L, 'd', 'omborchi')$q$, free_seeker),
    'saved_search_limit');
  delete from public.saved_searches where profile_id = free_seeker and name in ('b', 'c');
  insert into public.saved_searches (profile_id, name, keywords) values (free_seeker, 'd', 'omborchi');
  perform tests.fails(format(
    $q$insert into public.saved_searches (profile_id, name, keywords) values (%L, 'e', 'omborchi')$q$, free_seeker),
    'saved_search_limit');

  perform tests.login(plus_seeker);
  insert into public.saved_searches (profile_id, name, keywords)
    select plus_seeker, 'q' || g, 'omborchi' from generate_series(1, 5) g;
  assert (select quota from public.my_saved_search_quota()) is null,
    'Plus has a saved-search limit';

  -- An employer's plans do not list the key: no limit there.
  perform tests.login(boss);
  insert into public.saved_searches (profile_id, name, keywords)
    select boss, 'e' || g, 'omborchi' from generate_series(1, 3) g;

  -- Priority: stamped from the plan, whatever the client sends.
  perform tests.login(plus_seeker);
  insert into public.applications (job_id, applicant_id, priority)
    values (job1, plus_seeker, false) returning id into app;
  assert (select priority from public.applications where id = app),
    'a Plus seeker''s application is not priority';
  perform tests.login(free_seeker);
  insert into public.applications (job_id, applicant_id, priority)
    values (job2, free_seeker, true) returning id into app;
  assert not (select priority from public.applications where id = app),
    'a free seeker marked an application priority';

  -- Nobody changes it afterwards, not even the server.
  perform tests.superuser();
  update public.applications set priority = true where id = app;
  assert not (select priority from public.applications where id = app),
    'priority changed after insert';

  -- Views: the free seeker sees the count, not the list.
  perform tests.login(boss);
  perform public.log_resume_view(free_seeker);   -- same day: one row
  perform tests.login(boss2);
  perform public.log_resume_view(free_seeker);
  perform public.log_resume_view(boss);          -- not a seeker: ignored
  perform public.log_resume_view(boss2);         -- self: ignored
  perform tests.superuser();
  assert tests.count(format(
    'select 1 from public.resume_views where profile_id = %L', free_seeker)) = 2,
    'views are not one per company and day';
  assert tests.count(format(
    'select 1 from public.resume_views where profile_id in (%L, %L)', boss, boss2)) = 0,
    'a view of a non-seeker was logged';

  perform tests.login(free_seeker);
  assert public.my_resume_view_count() = 2, 'the count is wrong';
  perform tests.fails($q$select * from public.my_resume_views()$q$, 'entitlement_required');

  -- A seeker cannot log views (no company).
  perform public.log_resume_view(plus_seeker);
  perform tests.login(plus_seeker);
  assert public.my_resume_view_count() = 0, 'a seeker logged a view';

  -- The Plus seeker reads the list.
  perform tests.login(boss);
  perform public.log_resume_view(plus_seeker);
  perform tests.login(plus_seeker);
  select * into r from public.my_resume_views();
  assert r.company_name = 'Koʻrish Ombor' and r.views = 1,
    format('list row %s', row_to_json(r));

  -- A blocked company logs nothing.
  perform tests.superuser();
  perform set_config('app.moderating', '1', true);
  update public.companies set blocked_at = now() where id = company2;
  perform set_config('app.moderating', '', true);
  perform tests.login(boss2);
  perform public.log_resume_view(plus_seeker);
  perform tests.login(plus_seeker);
  assert public.my_resume_view_count() = 1, 'a blocked company logged a view';
end $$;
