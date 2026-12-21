-- Exercise the whole hiring journey as the two clients see it. The helper
-- creates synthetic identities, then every read and write uses a client role.
do $$
declare
  employer uuid := tests.user('employer@example.test', '{"role":"employer"}');
  seeker uuid := tests.user('seeker@example.test', '{"role":"job_seeker"}');
  company uuid;
  vacancy uuid;
  application uuid;
  next_status text;
begin
  perform tests.login(employer);
  insert into public.companies (name, slug, owner_id)
    values ('Test Transport', 'test-transport', auth.uid()) returning id into company;
  insert into public.jobs (
    company_id, posted_by, title, status, city, category_id,
    require_cover_letter, screening_questions
  ) values (
    company, auth.uid(), 'Haydovchi', 'draft', 'Toshkent',
    (select id from public.job_categories where is_active order by sort_order limit 1),
    true, '[{"id":"license","label":"Guvohnoma bormi?","type":"yesno","required":true}]'
  ) returning id into vacancy;
  update public.jobs set status = 'open' where id = vacancy;

  perform tests.anon();
  assert exists (
    select from public.job_feed where id = vacancy and status = 'open'
      and require_cover_letter and screening_questions->0->>'id' = 'license'
  ), 'the published vacancy is missing from discovery or has lost its requirements';

  perform tests.login(seeker);
  perform tests.fails(format(
    $q$insert into public.applications (job_id, applicant_id, cover_letter)
       values (%L, auth.uid(), 'Salom')$q$, vacancy), 'application_requirements_changed');
  insert into public.applications (job_id, applicant_id, cover_letter, answers)
    values (vacancy, auth.uid(), 'Salom', '{"license":"yes"}') returning id into application;
  assert exists (
    select from public.application_status_history
    where application_id = application and status = 'submitted'
  ), 'the candidate cannot see the submitted application in the timeline';

  perform tests.login(employer);
  assert exists (
    select from public.applications where id = application and job_id = vacancy
      and applicant_id = seeker and answers->>'license' = 'yes'
      and cover_letter = 'Salom' and current_status = 'submitted'
  ), 'the employer did not receive the completed application';

  foreach next_status in array array['viewed', 'shortlisted', 'interview', 'offer', 'hired'] loop
    perform tests.login(employer);
    insert into public.application_status_history (application_id, status, changed_by)
      values (application, next_status, auth.uid());
    perform tests.login(seeker);
    assert exists (
      select from public.applications where id = application and current_status = next_status
    ), 'the candidate did not see the new status ' || next_status;
    assert exists (
      select from public.application_status_history
      where application_id = application and status = next_status and changed_by = employer
    ), 'missing timeline entry for ' || next_status;
  end loop;

  assert exists (
    select from public.notifications where recipient_id = auth.uid()
      and type = 'application_update' and data->>'status' = 'hired'
  ), 'the candidate did not receive the hiring notification';
  perform tests.fails(format('select public.withdraw_application(%L)', application),
    'application_withdrawal_final_status');

  perform tests.login(employer);
  update public.jobs set status = 'closed' where id = vacancy;
  perform tests.login(seeker);
  assert not exists (select from public.job_feed where id = vacancy and status = 'open'),
    'the filled vacancy still accepts applications';
  assert exists (
    select from public.applications where id = application and current_status = 'hired'
  ), 'closing the vacancy hid the outcome from the candidate';
end $$;
