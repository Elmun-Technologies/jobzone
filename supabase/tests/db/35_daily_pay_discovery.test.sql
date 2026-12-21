-- Simulate an edit after the broadcast has ranked its list but before it
-- reaches the last job. This trigger exists only in this rolled-back test.
create function tests.change_remaining_rate() returns trigger language plpgsql as $$
begin
  update public.jobs set salary_period = 'day'
   where title = 'Yukchi week' and salary_period = 'week';
  return new;
end $$;
create trigger change_remaining_rate after insert on public.resume_broadcast_log
  for each row execute function tests.change_remaining_rate();

do $$
declare
  company uuid := tests.employer('daily-owner@example.test');
  seeker uuid := tests.user('daily-seeker@example.test');
  job uuid;
  daily uuid;
  unit text;
begin
  update public.profiles set role='job_seeker', city='Toshkent', headline='Yukchi' where id=seeker;
  -- These outrank the entire general pool by location and recency.
  for i in 1..31 loop
    daily := tests.job(company, 'Yukchi ' || i);
  end loop;
  update public.jobs set salary_period='day', salary_min=150000, salary_max=220000,
    payout_frequency='weekly', driver_licenses=array['B'] where company_id=company;
  foreach unit in array array['hour','month','shift','task','year',null,'week'] loop
    job := tests.job(company, 'Yukchi ' || coalesce(unit,'unknown'));
    update public.jobs set salary_period=unit, driver_licenses=array['B'],
      salary_min=20000, salary_max=30000, city='Buxoro', payout_frequency='daily',
      posted_at=now() - case when unit='week' then interval '2 days' else interval '1 day' end
      where id=job;
  end loop;

  perform tests.anon();
  assert (select count(*) from public.job_feed where company_id=company) = 38;
  assert (select count(*) from public.job_search_feed where salary_period='day') = 31;
  assert (select count(*) from public.local_job_feed('Toshkent') where salary_period='day') = 31;
  assert (select sum(open_jobs) from public.feed_category_counts()) = 7;
  assert not exists(select from public.feed_category_counts(array['Toshkent']));
  assert (select sum(open_jobs) from public.daily_category_counts()) = 31;
  assert (select sum(open_jobs) from public.daily_category_counts(array['Toshkent'])) = 31;
  assert not exists(select from public.daily_category_counts(array['Buxoro']));
  assert (select city='Buxoro' and open_jobs=7 from public.feed_city_counts(1));
  assert (select open_jobs from public.feed_marketplace_stats()) = 38;
  assert not (select prosecdef from pg_proc where oid='public.daily_category_counts(text[])'::regprocedure);
  perform tests.fails('select public.recommended_jobs()', 'permission denied');
  perform tests.fails('select public.local_recommended_jobs(null)', 'permission denied');
  perform tests.fails('select public.broadcast_resume()', 'permission denied');
  perform tests.fails('select public.run_saved_search_alerts()', 'permission denied');

  perform tests.login(seeker);
  assert (select count(*) from public.recommended_jobs()) = 7;
  assert not exists(select from public.recommended_jobs() where salary_period='day');
  assert (select count(*) from public.local_recommended_jobs('Toshkent')) = 7;
  assert not exists(select from public.local_recommended_jobs('Toshkent') where salary_period='day');
  assert (select count(*) from public.premium_collection_jobs('drivers',3)) = 3;
  assert not exists(select from public.premium_collection_jobs('drivers',3) c(id)
                    join public.job_feed f on f.id=c.id where f.salary_period='day');
  assert (public.broadcast_resume(10)->>'sent')::int = 6;
  assert (select used from public.my_resume_broadcast_quota()) = 6;
  assert not exists(select from public.applications a join public.job_feed f on f.id=a.job_id
                     where a.applicant_id=seeker and f.salary_period='day');
  assert (public.broadcast_resume(1)->>'sent')::int = 0;

  -- Explicit access is unaffected even when automatic sending is excluded.
  insert into public.bookmarks(profile_id, job_id) values(seeker,daily);
  insert into public.applications(applicant_id, job_id) values(seeker,daily);
  assert exists(select from public.my_bookmarked_jobs where id=daily and status='open');
  assert exists(select from public.my_applied_jobs where id=daily and status='open');
  assert (select used from public.my_resume_broadcast_quota()) = 6;
end $$;

do $$
declare
  company uuid := tests.employer('daily-alert-owner@example.test');
  seeker uuid := tests.user('daily-alert-seeker@example.test');
  follower uuid := tests.user('daily-alert-follower@example.test');
  daily uuid := tests.job(company, 'Maktab oshpazi');
  normal uuid := tests.job(company, 'Maktab oshpazi');
  ignored_job uuid := tests.job(company, 'Maktab oshpazi');
  ignored_city uuid := tests.job(company, 'Maktab oshpazi');
  daily_save uuid;
  general_save uuid;
begin
  update public.jobs set salary_period='day', salary_min=150000, salary_max=220000
   where id in (daily,ignored_job,ignored_city);
  update public.jobs set city='Buxoro' where id=ignored_city;
  update public.jobs set salary_period=null, payout_frequency='daily' where id=normal;
  insert into public.company_follows(profile_id,company_id,last_alerted_at)
    values(follower,company,now()-interval '25 hours');
  perform tests.login(seeker);
  insert into public.dismissed_jobs(profile_id,job_id) values(seeker,ignored_job);
  perform tests.fails('select public.run_saved_search_alerts()', 'permission denied');
  perform tests.fails(format(
    'insert into public.saved_searches(profile_id,name,daily_pay) values (%L,''All'',true)',seeker),
    'saved_search_empty_criteria');
  insert into public.saved_searches(profile_id,name,keywords,city,last_alerted_at)
    values(seeker,'General','ошпази','Toshkent',now()-interval '25 hours') returning id into general_save;
  assert (select not daily_pay from public.saved_searches where id=general_save);
  insert into public.saved_searches(profile_id,name,keywords,city,last_alerted_at,daily_pay)
    values(seeker,'Daily','ошпази','Toshkent',now()-interval '25 hours',true) returning id into daily_save;
  perform tests.login(follower);
  assert not exists(select from public.saved_searches where id in (general_save,daily_save));
  perform tests.superuser();
  perform set_config('role','service_role',true);
  assert public.run_saved_search_alerts() = 2;
  assert public.run_saved_search_alerts() = 0;
  assert public.run_company_follow_alerts() = 4;
  perform tests.superuser();
  assert exists(select from public.notifications where recipient_id=seeker
                and data->>'saved_search_id'=general_save::text and data->>'job_id'=normal::text);
  assert exists(select from public.notifications where recipient_id=seeker
                and data->>'saved_search_id'=daily_save::text and data->>'job_id'=daily::text);
  assert exists(select from public.notifications where recipient_id=follower
                and data->>'source'='company_follow' and data->>'job_id'=daily::text);
end $$;
