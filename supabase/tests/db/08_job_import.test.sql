-- Vacancy import (0107): admin-only sources and queue, import_vacancy() makes
-- an ownerless company + a jobs row, dedupes, and nobody can apply to or
-- impersonate an imported vacancy.

do $$
declare
  admin_uid uuid := tests.user('admin-import@test.uz');
  seeker uuid := tests.user('seeker-import@test.uz');
  company uuid := tests.employer('own-import@test.uz', 'Korzinka');
  owner uuid := tests.owner_of(company);
  src uuid;
  src_auto uuid;
  post uuid;
  post2 uuid;
  post3 uuid;
  job1 uuid;
  job2 uuid;
  job3 uuid;
  own_job uuid;
  co uuid;
begin
  -- Sources: admin only, handle normalised.
  perform tests.login(seeker);
  perform tests.fails($q$ select public.admin_upsert_import_source(null, 'telegram', 'ishbor', null) $q$, 'admin only');
  assert tests.count('select 1 from public.import_sources') = 0, 'non-admin reads sources';

  perform tests.login(admin_uid, admin => true);
  src := public.admin_upsert_import_source(null, 'telegram', 'https://t.me/s/Ish_Toshkent/', 'Ish Toshkent');
  assert (select handle from public.import_sources where id = src) = 'Ish_Toshkent', 'handle not normalised';
  perform tests.fails($q$ select public.admin_upsert_import_source(null, 'web', 'http://plain.example', null) $q$, 'bad url');
  perform tests.fails($q$ select public.admin_upsert_import_source(null, 'telegram', 'a b', null) $q$, 'bad telegram');
  perform tests.fails($q$ select public.admin_upsert_import_source(null, 'rss', 'https://x.uz/rss', null, 'Mars') $q$, 'bad region');
  src_auto := public.admin_upsert_import_source(null, 'rss', 'https://jobs.example.uz/rss', 'Example', 'Samarqand',
                                                null, true);
  assert tests.count('select 1 from public.import_sources') = 2, 'admin cannot read sources';
  assert (select count(*) from public.admin_audit_log where action like 'import_source.%') = 2, 'no audit';

  -- import_vacancy is the edge function's (service role), nobody else's.
  perform tests.superuser();
  insert into public.imported_posts (source_id, external_id, external_url, text_hash, raw_text)
  values (src, '101', 'https://t.me/Ish_Toshkent/101', md5('a'), 'Kassir kerak. Korzinka. +998901112233')
  returning id into post;
  insert into public.imported_posts (source_id, external_id, external_url, text_hash, raw_text)
  values (src, '102', 'https://t.me/Ish_Toshkent/102', md5('b'), 'Kassir kerak (qayta)')
  returning id into post2;
  insert into public.imported_posts (source_id, external_id, external_url, text_hash, raw_text)
  values (src_auto, 'x1', 'https://jobs.example.uz/1', md5('c'), 'Haydovchi')
  returning id into post3;

  perform tests.login(admin_uid, admin => true);
  perform tests.fails(format('select public.import_vacancy(%L, %L)', post, '{"title":"x"}'), 'permission denied');
  perform tests.superuser();

  job1 := public.import_vacancy(post, jsonb_build_object(
    'title', 'Kassir', 'company_name', 'OOO «Korzinka»', 'region', 'Toshkent shahri',
    'salary_min', 4000000, 'salary_max', 3000000, 'currency', 'uzs',
    'job_type', 'nonsense', 'contact_phone', '+998 90 111 22 33',
    'contact_telegram', '@hr_korzinka', 'category', 'retail'));

  select company_id into co from public.jobs where id = job1;
  assert co <> company, 'import attached to a company somebody owns';
  assert (select owner_id is null from public.companies where id = co), 'import company has an owner';
  assert (select status from public.jobs where id = job1) = 'draft', 'not a draft without auto_publish';
  assert (select salary_max is null and salary_min = 4000000 and currency = 'UZS' and job_type is null
            and show_phone_on_listing and source_url = 'https://t.me/Ish_Toshkent/101'
            and source_contact = '@hr_korzinka' and source_name = 'Ish Toshkent'
            and category_id = (select id from public.job_categories where slug = 'retail')
            from public.jobs where id = job1), 'fields not cleaned';
  assert (select status from public.imported_posts where id = post) = 'imported', 'post not marked';

  -- The same vacancy again (other post, spacing/case of the employer) is the same job.
  job2 := public.import_vacancy(post2, jsonb_build_object(
    'title', 'Kassir', 'company_name', 'korzinka', 'contact_phone', '998901112233'));
  assert job2 = job1, 'duplicate imported twice';
  assert (select status from public.imported_posts where id = post2) = 'duplicate', 'duplicate not marked';

  -- No employer name: the source is the company. Auto-publish opens it.
  job3 := public.import_vacancy(post3, jsonb_build_object('title', 'Haydovchi', 'region', 'Atlantis'));
  assert (select status from public.jobs where id = job3) = 'open', 'auto_publish did not open';
  assert (select region from public.jobs where id = job3) = 'Samarqand', 'default region not used';
  assert (select c.name from public.jobs j join public.companies c on c.id = j.company_id
           where j.id = job3) = 'Example', 'source not used as employer';
  assert (select source_url from public.job_feed where id = job3) = 'https://jobs.example.uz/1',
    'job_feed lacks the source';

  -- Nobody can apply to an imported vacancy.
  perform tests.login(seeker);
  perform tests.fails(format(
    'insert into public.applications (job_id, applicant_id) values (%L, %L)', job3, seeker), 'imported_job');

  -- An employer cannot dress their own vacancy up as imported.
  own_job := tests.job(company, 'Sotuvchi');
  perform tests.login(owner);
  update public.jobs set source_url = 'https://evil.example', source_name = 'x' where id = own_job;
  insert into public.jobs (company_id, posted_by, title, status, source_url)
  values (company, owner, 'Yuk tashuvchi', 'draft', 'https://evil.example');
  update public.companies set import_key = 'korzinka' where id = company;
  perform tests.superuser();
  assert (select source_url is null from public.jobs where id = own_job), 'employer set source_url';
  assert not exists (select 1 from public.jobs where title = 'Yuk tashuvchi' and source_url is not null),
    'employer inserted source_url';
  assert (select import_key is null from public.companies where id = company), 'employer set import_key';

  -- Admin: publish / reject imported drafts only.
  perform tests.login(owner);
  perform tests.fails(format('select public.admin_publish_imported_job(%L)', job1), 'admin only');
  perform tests.login(admin_uid, admin => true);
  perform tests.fails(format('select public.admin_publish_imported_job(%L)', own_job), 'not an imported draft');
  perform public.admin_publish_imported_job(job1);
  perform tests.superuser();
  assert (select status from public.jobs where id = job1) = 'open', 'publish failed';

  perform tests.login(admin_uid, admin => true);
  perform tests.fails(format('select public.admin_reject_imported_job(%L)', job1), 'not an imported draft');
  perform public.admin_set_import_source_auto_publish(src_auto, false);
  perform public.admin_set_import_source_active(src, false);
  perform tests.superuser();
  assert (select not auto_publish from public.import_sources where id = src_auto), 'auto flag';
  assert (select not is_active from public.import_sources where id = src), 'active flag';

  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
  values (src, '103', md5('d'), 'Farrosh') returning id into post;
  job2 := public.import_vacancy(post, '{"title":"Farrosh"}'::jsonb);
  perform tests.login(admin_uid, admin => true);
  perform public.admin_reject_imported_job(job2);
  perform tests.superuser();
  assert not exists (select 1 from public.jobs where id = job2), 'rejected draft kept';
  assert (select status from public.imported_posts where id = post) = 'rejected', 'post not rejected';

  perform tests.login(admin_uid, admin => true);
  perform public.admin_delete_import_source(src);
  perform tests.superuser();
  assert not exists (select 1 from public.imported_posts where source_id = src), 'posts outlived the source';
end $$;
