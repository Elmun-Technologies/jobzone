-- Employer plan features (0118): Brend / Premium highlights, shortlists, the
-- premium badge, vacancy views and analytics.

do $$
declare
  company uuid := tests.employer('plus-boss@test.uz', 'Plus Ombor');
  boss uuid := tests.owner_of(company);
  company2 uuid := tests.employer('plus-boss2@test.uz', 'Plus Two');
  boss2 uuid := tests.owner_of(company2);
  seeker uuid := tests.user('plus-seeker@test.uz');
  vetted uuid := tests.user('plus-vetted@test.uz');
  green uuid := tests.user('plus-green@test.uz');
  j1 uuid; j2 uuid; j3 uuid; jx uuid;
  r record;
  a jsonb;
begin
  perform tests.superuser();
  update public.profiles set role = 'employer' where id in (boss, boss2);
  j1 := tests.job(company, 'Omborchi');
  j2 := tests.job(company, 'Yuk tashuvchi');
  j3 := tests.job(company, 'Qorovul');
  jx := tests.job(company2, 'Haydovchi');
  update public.jobs set posted_at = now() - interval '3 days'
   where id in (j1, j2, j3, jx);

  -- Two open-to-work seekers who match "Omborchi": one experienced and
  -- verified, one with no experience.
  perform set_config('app.granting_verification', '1', true);
  update public.profiles
     set role = 'job_seeker', is_open_to_work = true, city = 'Toshkent',
         headline = 'Omborchi', desired_positions = array['Omborchi'],
         experience_level = case when id = vetted then '3_5' else 'none' end,
         worker_verified_at = case when id = vetted then now() end
   where id in (vetted, green);
  perform set_config('app.granting_verification', '', true);
  insert into public.experiences (profile_id, title, company_name)
  values (vetted, 'Omborchi', 'Eski ombor');

  -- Logs are closed to clients.
  perform tests.login(boss);
  perform tests.fails($q$select 1 from public.plan_highlight_log$q$, 'permission denied');
  perform tests.fails($q$select 1 from public.job_view_days$q$, 'permission denied');

  -- ── Switched off ────────────────────────────────────────────────────────
  -- Nothing is sold: no highlight, nobody premium; shortlists and analytics
  -- open to every owner.
  perform tests.fails(format($q$select public.plan_highlight_job(%L)$q$, j1),
    'entitlement_required');
  assert not public.is_premium_employer(company), 'premium while off';
  assert (select count(*) from public.shortlist_candidates(j1)) = 1,
    'vetted shortlist while off';
  assert (select id from public.shortlist_candidates(j1)) = vetted, 'vetted is the experienced one';
  a := public.employer_analytics(30);
  assert jsonb_array_length(a -> 'daily') = 30, format('daily %s', a -> 'daily');
  perform tests.login(boss2);
  perform tests.fails(format($q$select * from public.shortlist_candidates(%L)$q$, j1),
    'not authorized');

  -- ── Views ───────────────────────────────────────────────────────────────
  perform tests.anon();
  perform public.log_job_view(j1);
  perform tests.login(seeker);
  perform public.log_job_view(j1);
  perform public.log_job_view(j2);
  perform tests.login(boss);
  perform public.log_job_view(j1);          -- the owner's own view: not counted
  perform tests.superuser();
  assert (select views from public.job_view_days where job_id = j1) = 2, 'j1 views';
  update public.jobs set status = 'closed' where id = j3;
  perform tests.login(seeker);
  perform public.log_job_view(j3);          -- closed: not counted
  perform tests.superuser();
  assert not exists (select 1 from public.job_view_days where job_id = j3), 'closed counted';

  -- An application and an interview, for the analytics.
  perform tests.login(seeker);
  insert into public.applications (job_id, applicant_id) values (j1, seeker);
  perform tests.login(boss);
  insert into public.application_status_history (application_id, status, changed_by)
  select id, 'interview', boss from public.applications where job_id = j1;
  a := public.employer_analytics(7);
  select x into r from jsonb_array_elements(a -> 'jobs') x
   where x ->> 'job_id' = j1::text;
  assert (r.x ->> 'views')::int = 2 and (r.x ->> 'applications')::int = 1
     and (r.x ->> 'interviews')::int = 1, format('j1 analytics %s', r.x);

  -- ── Switched on: free plan ──────────────────────────────────────────────
  perform tests.superuser();
  update public.platform_settings
     set value = value || '{"enabled": true}'::jsonb
   where key = 'subscriptions';
  perform tests.login(boss);
  perform tests.fails(format($q$select public.plan_highlight_job(%L)$q$, j1),
    'entitlement_required');
  perform tests.fails(format($q$select * from public.shortlist_candidates(%L)$q$, j1),
    'entitlement_required');
  perform tests.fails($q$select public.employer_analytics(30)$q$, 'entitlement_required');
  assert (select quota from public.my_employer_quota() where key = 'brand_listings') = 0,
    'free brand quota';

  -- ── Start: one Brend a month ────────────────────────────────────────────
  perform tests.superuser();
  perform public._grant_subscription(boss, 'employer_start', 'admin', null, 30);
  perform tests.login(boss);
  assert public.plan_highlight_job(j1) = 'brand', 'j1 brand';
  assert public.plan_highlight_job(j1) = 'brand', 'repeat is free';
  perform tests.fails(format($q$select public.plan_highlight_job(%L)$q$, j2),
    'brand_listing_limit');
  select * into r from public.my_employer_quota() where key = 'brand_listings';
  assert r.used = 1 and r.quota = 1, format('start quota %s', row_to_json(r));
  perform tests.superuser();
  assert (select boost_kind from public.jobs where id = j1) = 'brand', 'boost written';
  -- A client still cannot write the boost columns itself.
  perform tests.login(boss);
  update public.jobs set boost_kind = 'premium', boosted_until = now() + interval '9 days'
   where id = j2;
  perform tests.superuser();
  assert (select boost_kind from public.jobs where id = j2) is null, 'client boosted';
  perform tests.login(boss);
  perform tests.fails(format($q$select public.plan_highlight_job(%L)$q$, j3), 'job_not_open');
  -- Start has no shortlist or analytics.
  perform tests.fails(format($q$select * from public.shortlist_candidates(%L)$q$, j1),
    'entitlement_required');

  -- ── Pro: Premium for every vacancy, both shortlists, the badge ──────────
  perform tests.superuser();
  perform public._grant_subscription(boss, 'employer_pro', 'admin', null, 30);
  perform tests.login(boss);
  assert public.plan_highlight_job(j1) = 'premium', 'brand upgraded to premium';
  assert public.plan_highlight_job(j2) = 'premium', 'j2 premium';
  assert (select quota from public.my_employer_quota() where key = 'brand_listings') is null,
    'pro quota unlimited';
  assert (select count(*) from public.shortlist_candidates(j1, true)) = 1, 'verified shortlist';
  assert jsonb_typeof(public.employer_analytics(30) -> 'jobs') = 'array', 'pro analytics';
  perform tests.anon();
  assert public.is_premium_employer(company), 'pro is premium';
  assert not public.is_premium_employer(company2), 'free is not premium';

  -- ── Business: vetted but not verified ───────────────────────────────────
  perform tests.superuser();
  perform public._grant_subscription(boss2, 'employer_business', 'admin', null, 30);
  update public.profiles set city = 'Toshkent' where id = boss2;
  perform tests.login(boss2);
  perform public.shortlist_candidates(jx);
  perform tests.fails(format($q$select * from public.shortlist_candidates(%L, true)$q$, jx),
    'entitlement_required');
end $$;
