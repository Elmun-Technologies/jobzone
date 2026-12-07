-- Applying, the status pipeline, and who hears about what.

do $$
declare
  company uuid := tests.employer('boss@test.uz', 'Koʻk Ombor');
  boss uuid := tests.owner_of(company);
  rival uuid := tests.owner_of(tests.employer('rival@test.uz', 'Rival'));
  seeker uuid := tests.user('seeker@test.uz', '{"full_name":"Aziz Karimov"}');
  stranger uuid := tests.user('stranger@test.uz');
  job uuid := tests.job(company, 'Omborchi');
  draft uuid := tests.job(company, 'Qoralama', 'draft');
  app uuid;
begin
  -- A guest cannot apply; a seeker cannot apply as someone else or to a draft.
  perform tests.anon();
  perform tests.fails(format(
    $q$insert into public.applications (job_id, applicant_id) values (%L, %L)$q$, job, seeker));
  perform tests.login(stranger);
  perform tests.fails(format(
    $q$insert into public.applications (job_id, applicant_id) values (%L, %L)$q$, job, seeker));
  perform tests.login(seeker);
  perform tests.fails(format(
    $q$insert into public.applications (job_id, applicant_id) values (%L, %L)$q$, draft, seeker),
    'application_job_unavailable');

  -- The seeker applies; they cannot pick their own status.
  insert into public.applications (job_id, applicant_id, current_status, cover_letter)
  values (job, seeker, 'hired', 'Salom')
  returning id into app;
  perform tests.superuser();
  assert (select current_status from public.applications where id = app) = 'submitted',
    'an applicant chose their own status';
  assert (select applicants_count from public.jobs where id = job) = 1,
    'applicants_count did not move';

  -- Applying twice is refused.
  perform tests.login(seeker);
  perform tests.fails(format(
    $q$insert into public.applications (job_id, applicant_id) values (%L, %L)$q$, job, seeker));

  -- The employer hears about the new applicant at once.
  perform tests.superuser();
  assert exists (
    select 1 from public.notifications
     where recipient_id = boss and type = 'new_applicant'
       and data ->> 'application_id' = app::text
       and data ->> 'job_id' = job::text
       and data ->> 'applicant_name' = 'Aziz Karimov'
       and data ->> 'job_title' = 'Omborchi'
  ), 'the employer was not notified of a new application';
  assert not exists (
    select 1 from public.notifications where recipient_id = seeker
  ), 'the applicant was notified about their own application';

  -- Who sees the application: the applicant and the job owner, nobody else.
  perform tests.login(boss);
  assert tests.count(format('select 1 from public.applications where id = %L', app)) = 1,
    'the employer cannot see an application to their job';
  perform tests.login(rival);
  assert tests.count(format('select 1 from public.applications where id = %L', app)) = 0,
    'another employer can see the application';
  perform tests.login(stranger);
  assert tests.count(format('select 1 from public.applications where id = %L', app)) = 0,
    'a stranger can see the application';

  -- The seeker cannot move their own application along.
  perform tests.login(seeker);
  perform tests.fails(format(
    $q$insert into public.application_status_history (application_id, status, changed_by)
       values (%L, 'hired', %L)$q$, app, seeker));
  update public.applications set current_status = 'hired' where id = app;
  perform tests.superuser();
  assert (select current_status from public.applications where id = app) = 'submitted',
    'an applicant changed their own status';

  -- The employer moves it through history; current_status follows and the
  -- applicant is notified.
  perform tests.login(boss);
  insert into public.application_status_history (application_id, status, changed_by)
  values (app, 'interview', boss);
  perform tests.superuser();
  assert (select current_status from public.applications where id = app) = 'interview',
    'current_status did not follow the history';
  assert exists (
    select 1 from public.notifications
     where recipient_id = seeker and type = 'application_update'
       and data ->> 'status' = 'interview'
  ), 'the applicant was not told about the status change';

  -- An employer cannot rewrite who applied or what they wrote.
  perform tests.login(boss);
  begin
    update public.applications
       set applicant_id = stranger, cover_letter = 'forged'
     where id = app;
  exception when others then null;
  end;
  perform tests.superuser();
  assert (select applicant_id from public.applications where id = app) = seeker,
    'an employer moved an application to another person';
  assert (select cover_letter from public.applications where id = app) = 'Salom',
    'an employer rewrote the applicant''s cover letter';

  -- Notifications are private to their recipient.
  perform tests.login(stranger);
  assert tests.count(format(
    'select 1 from public.notifications where recipient_id = %L', seeker)) = 0,
    'a stranger can read someone''s notifications';

  -- Every notification row asks notify-dispatch to deliver it once the
  -- secrets are configured (go-live §2).
  perform tests.superuser();
  insert into private.app_secrets (name, value) values
    ('notify_dispatch_url', 'https://example.supabase.co/functions/v1/notify-dispatch'),
    ('edge_shared_secret', 'test-secret')
  on conflict (name) do update set value = excluded.value;
  delete from net.http_request_queue;
  perform tests.login(boss);
  insert into public.application_status_history (application_id, status, changed_by)
  values (app, 'hired', boss);
  perform tests.superuser();
  assert exists (
    select 1 from net.http_request_queue where url like '%/notify-dispatch'
  ), 'a notification did not reach notify-dispatch';
end $$;
