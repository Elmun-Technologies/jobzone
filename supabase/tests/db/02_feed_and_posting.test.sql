-- Posting is free and automatically visible everywhere (invariant 3), the
-- feed hides what it must, and the paid-listing switch still works.

do $$
declare
  company uuid := tests.employer('boss@test.uz', 'Koʻk Ombor');
  boss uuid := tests.owner_of(company);
  rival uuid := tests.owner_of(tests.employer('rival@test.uz', 'Rival'));
  admin uuid := tests.user('admin@test.uz');
  open_job uuid;
  draft uuid;
  second uuid;
  third uuid;
  n bigint;
  stats jsonb;
begin
  -- Seeded categories exist and are readable by a guest.
  perform tests.anon();
  assert tests.count('select 1 from public.job_categories where is_active') >= 8,
    'categories are not seeded';

  -- Posting is free by default, and both clients ask the same function.
  assert public.listing_payment_required() = false, 'posting is not free';

  -- An employer publishes; a guest sees it at once in job_feed, with its
  -- company and category joined in.
  open_job := tests.job(company, 'Omborchi');
  perform tests.anon();
  assert tests.count(format(
    $q$select 1 from public.job_feed where id = %L and status = 'open'
          and company_name = 'Koʻk Ombor' and category_name is not null$q$, open_job)) = 1,
    'a published job is not in job_feed for a guest';

  -- A second and third vacancy publish too (the paid rule is off).
  second := tests.job(company, 'Kassir');
  third := tests.job(company, 'Kuryer');
  perform tests.anon();
  assert tests.count(format(
    $q$select 1 from public.job_feed where company_id = %L$q$, company)) = 3,
    'free posting stopped after the first vacancy';

  -- Drafts are the owner's alone.
  draft := tests.job(company, 'Qoralama', 'draft');
  perform tests.anon();
  assert tests.count(format('select 1 from public.job_feed where id = %L', draft)) = 0,
    'a guest can see a draft';
  perform tests.login(rival);
  assert tests.count(format('select 1 from public.jobs where id = %L', draft)) = 0,
    'another employer can see a draft';
  perform tests.login(boss);
  assert tests.count(format('select 1 from public.job_feed where id = %L', draft)) = 1,
    'the owner cannot see their own draft';

  -- The phone stays hidden unless the employer chose to show it.
  perform tests.login(boss);
  update public.jobs set contact_phone = '+998901112233', show_phone_on_listing = false
   where id = open_job;
  perform tests.anon();
  assert (select contact_phone from public.job_feed where id = open_job) is null,
    'job_feed leaks a hidden contact phone';
  perform tests.login(boss);
  update public.jobs set show_phone_on_listing = true where id = open_job;
  perform tests.anon();
  assert (select contact_phone from public.job_feed where id = open_job) = '+998901112233',
    'a phone the employer chose to show is missing';

  -- Expired vacancies drop out of the feed.
  perform tests.superuser();
  update public.jobs set expires_at = now() - interval '1 day' where id = third;
  perform tests.anon();
  assert tests.count(format('select 1 from public.job_feed where id = %L', third)) = 0,
    'an expired job is still in job_feed';

  -- Closing a vacancy removes it for guests.
  perform tests.login(boss);
  update public.jobs set status = 'closed' where id = second;
  perform tests.anon();
  assert tests.count(format('select 1 from public.job_feed where id = %L', second)) = 0,
    'a closed job is still public';

  -- Blocking (moderation) hides a job, and the owner cannot unblock it.
  perform tests.login(admin, admin => true);
  perform public.admin_set_job_blocked(open_job, true, 'spam');
  perform tests.anon();
  assert tests.count(format('select 1 from public.jobs where id = %L', open_job)) = 0,
    'a blocked job is still public';
  perform tests.login(boss);
  update public.jobs set blocked_at = null where id = open_job;
  perform tests.superuser();
  assert (select blocked_at from public.jobs where id = open_job) is not null,
    'an employer unblocked their own job';
  assert exists (select 1 from public.admin_audit_log where target_id = open_job::text),
    'blocking a job left no audit-log row';
  perform tests.login(admin, admin => true);
  perform public.admin_set_job_blocked(open_job, false, null);
  perform tests.superuser();

  -- 0099 aggregates answer a guest.
  perform tests.anon();
  stats := to_jsonb((select s from public.feed_marketplace_stats() s limit 1));
  assert stats is not null, 'feed_marketplace_stats() returned nothing';
  assert tests.count('select * from public.feed_category_counts(null)') >= 1,
    'feed_category_counts() is empty with an open job';

  -- The paid-listing switch still guards publishing when turned on: the
  -- first vacancy stays free, a further one is refused without payment.
  perform tests.superuser();
  update public.platform_settings set value = '{"required": true}'
   where key = 'listing_payment';
  assert public.listing_payment_required(), 'the listing_payment switch is ignored';
  perform tests.login(boss);
  perform tests.fails(format(
    $q$insert into public.jobs (company_id, posted_by, title, status)
       values (%L, %L, 'Paid one', 'open')$q$, company, boss));
  perform tests.superuser();
end $$;
