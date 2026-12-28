-- Vacancy import (0110): admin-only sources and queue, import_vacancy() makes
-- an ownerless company + a jobs row, opens it unless the source is on review
-- or the text shows a fraud signal, dedupes across sources by the employer's
-- contact, and nobody can apply to or impersonate an imported vacancy. A
-- source and a post are each handed to one run (claim_import_*).

do $$
declare
  admin_uid uuid := tests.user('admin-import@test.uz');
  seeker uuid := tests.user('seeker-import@test.uz');
  company uuid := tests.employer('own-import@test.uz', 'Korzinka');
  owner uuid := tests.owner_of(company);
  src uuid;
  src_auto uuid;
  src_def uuid;
  src_web uuid;
  post4 uuid;
  job4 uuid;
  claimed uuid;
  n int;
  post uuid;
  post2 uuid;
  post3 uuid;
  job1 uuid;
  job2 uuid;
  job3 uuid;
  own_job uuid;
  co uuid;
begin
  -- The catalogue (0112): every row a readable public channel with a valid
  -- default region, single-trade channels with their category, all on
  -- auto-publish. The rest of this file then starts from an empty list.
  perform tests.superuser();
  select count(*) into n from public.import_sources;
  assert n = 364, 'catalogue size ' || n;
  assert not exists (
    select 1 from public.import_sources
     where kind <> 'telegram' or handle !~ '^[a-z][a-z0-9_]{3,63}$'
        or not auto_publish or not is_active
        or interval_minutes not in (30, 180, 1440)
        or (default_region is not null
            and not (default_region = any (public.import_region_names())))
  ), 'a catalogue row is malformed';
  assert (select count(*) from public.import_sources where default_region is not null) = 183, 'regions';
  assert (select count(*) from public.import_sources where default_category_id is not null) = 50,
    'a trade of the catalogue names no category';
  delete from public.import_sources;

  -- Sources: admin only, handle normalised.
  perform tests.login(seeker);
  perform tests.fails($q$ select public.admin_upsert_import_source(null, 'telegram', 'ishbor', null) $q$, 'admin only');
  assert tests.count('select 1 from public.import_sources') = 0, 'non-admin reads sources';

  perform tests.login(admin_uid, admin => true);
  -- This one is put on review: its vacancies wait as drafts.
  src := public.admin_upsert_import_source(null, 'telegram', 'https://t.me/s/Ish_Toshkent/', 'Ish Toshkent',
                                           null, null, false);
  assert (select handle from public.import_sources where id = src) = 'ish_toshkent', 'handle not normalised';
  perform tests.fails($q$ select public.admin_upsert_import_source(null, 'telegram', '@ISH_TOSHKENT') $q$, 'duplicate key');
  perform tests.fails($q$ select public.admin_upsert_import_source(null, 'web', 'http://plain.example', null) $q$, 'bad url');
  perform tests.fails($q$ select public.admin_upsert_import_source(null, 'telegram', 'a b', null) $q$, 'bad telegram');
  perform tests.fails($q$ select public.admin_upsert_import_source(null, 'rss', 'https://x.uz/rss', null, 'Mars') $q$, 'bad region');
  src_auto := public.admin_upsert_import_source(null, 'rss', 'https://jobs.example.uz/rss', 'Example', 'Samarqand',
                                                null, true);
  -- A source added with nothing but its name publishes on its own.
  src_def := public.admin_upsert_import_source(null, 'telegram', '@uz_ish_bozori');
  assert (select auto_publish and is_active and interval_minutes = 30
            from public.import_sources where id = src_def), 'a new source does not run by itself';
  src_web := public.admin_upsert_import_source(null, 'web', 'https://jobs.example.uz/vacancies', 'Example jobs');
  assert tests.count('select 1 from public.import_sources') = 4, 'admin cannot read sources';
  assert (select count(*) from public.admin_audit_log where action like 'import_source.%') = 4, 'no audit';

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
    'title', 'Kassir', 'company_name', 'korzinka', 'contact_phone', '998901112233', 'salary_min', 4000000));
  assert job2 = job1, 'duplicate imported twice';
  assert (select status from public.imported_posts where id = post2) = 'duplicate', 'duplicate not marked';

  -- Another channel reposts it with its own wrapper and no employer name:
  -- the phone and the role are what stay the same.
  insert into public.imported_posts (source_id, external_id, external_url, text_hash, raw_text)
  values (src_def, '7', 'https://t.me/uz_ish_bozori/7', md5('e'), 'KASSIR kerak!!! tel 90 111-22-33')
  returning id into post4;
  job4 := public.import_vacancy(post4, jsonb_build_object(
    'title', 'kassir', 'contact_phone', '+998901112233', 'salary_min', 4000000));
  assert job4 = job1, 'repost in another channel imported twice';
  -- The same phone hiring for another role is another vacancy.
  insert into public.imported_posts (source_id, external_id, external_url, text_hash, raw_text)
  values (src_def, '8', 'https://t.me/uz_ish_bozori/8', md5('f'), 'Farrosh kerak tel 90 111-22-33')
  returning id into post4;
  job4 := public.import_vacancy(post4, jsonb_build_object(
    'title', 'Farrosh', 'contact_phone', '+998901112233', 'salary_min', 3000000));
  assert job4 <> job1, 'two roles of one employer merged';
  assert (select status from public.jobs where id = job4) = 'open', 'default source did not publish';

  -- A fraud signal keeps the vacancy out altogether (0126), even on an auto source.
  insert into public.imported_posts (source_id, external_id, external_url, text_hash, raw_text)
  values (src_def, '9', 'https://t.me/uz_ish_bozori/9', md5('g'), 'Operator kerak')
  returning id into post4;
  job4 := public.import_vacancy(post4, jsonb_build_object(
    'title', 'Operator', 'contact_telegram', '@easy_job', 'salary_min', 4000000,
    'description', 'Ishga joylash uchun oldindan toʻlov 200 000 soʻm'));
  assert job4 is null, 'scam signal was imported';
  assert not exists (select 1 from public.jobs where title = 'Operator' and source_contact = '@easy_job'),
    'scam vacancy stored';
  assert (select status = 'rejected' and reason = 'scam: upfront_fee'
            from public.imported_posts where id = post4), 'rejection not explained';

  -- A listing page: each vacancy links to its own page, and that page tells
  -- two contact-less vacancies with one title apart.
  insert into public.imported_posts (source_id, external_id, external_url, text_hash, raw_text)
  values (src_web, 'h1', 'https://jobs.example.uz/vacancies', md5('h'), 'Sotuvchi ... Sotuvchi ...')
  returning id into post4;
  job4 := public.import_vacancy(post4, jsonb_build_object('title', 'Sotuvchi', 'url', 'https://jobs.example.uz/v/5', 'salary_min', 3000000));
  assert (select source_url from public.jobs where id = job4) = 'https://jobs.example.uz/v/5', 'vacancy page not linked';
  assert public.import_vacancy(post4, jsonb_build_object('title', 'Sotuvchi', 'url', 'https://jobs.example.uz/v/6', 'salary_min', 3000000)) <> job4,
    'two vacancies of a listing merged';
  assert public.import_vacancy(post4, jsonb_build_object('title', 'Sotuvchi', 'url', 'https://jobs.example.uz/v/5', 'salary_min', 3000000)) = job4,
    'a listing vacancy imported twice';
  assert (select cardinality(job_ids) from public.imported_posts where id = post4) = 2, 'post lost its vacancies';
  -- A post's own link is not replaced by one the text names (channels, feeds).
  insert into public.imported_posts (source_id, external_id, external_url, text_hash, raw_text)
  values (src_def, '10', 'https://t.me/uz_ish_bozori/10', md5('i'), 'Oshpaz kerak')
  returning id into post4;
  job4 := public.import_vacancy(post4, jsonb_build_object('title', 'Oshpaz', 'url', 'https://evil.example/x', 'salary_min', 3000000));
  assert (select source_url from public.jobs where id = job4) = 'https://t.me/uz_ish_bozori/10', 'post link replaced';
  -- An untitled source is named by its channel or its site, never by a URL.
  assert (select source_name from public.jobs where id = job4) = 'uz_ish_bozori', 'channel not named';
  perform tests.login(admin_uid, admin => true);
  src_web := public.admin_upsert_import_source(null, 'web', 'https://www.ishlar.example.uz/list?page=1');
  perform tests.superuser();
  insert into public.imported_posts (source_id, external_id, external_url, text_hash, raw_text)
  values (src_web, 'h9', 'https://www.ishlar.example.uz/list?page=1', md5('l'), 'Qorovul kerak')
  returning id into post4;
  job4 := public.import_vacancy(post4, jsonb_build_object('title', 'Qorovul', 'salary_min', 3000000));
  assert (select j.source_name = 'ishlar.example.uz' and c.name = 'ishlar.example.uz'
            from public.jobs j join public.companies c on c.id = j.company_id where j.id = job4),
    'site not named by its host';

  -- No employer name: the source is the company. Auto-publish opens it.
  job3 := public.import_vacancy(post3, jsonb_build_object('title', 'Haydovchi', 'region', 'Atlantis', 'salary_min', 3000000));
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

  -- Early access (0109) never covers an imported vacancy: it takes no
  -- applications here and its contact is public at the source. An employer's
  -- own vacancy with the same pay is in the window.
  update public.platform_settings
     set value = value || '{"enabled": true}'::jsonb
   where key = 'subscriptions';
  update public.jobs
     set salary_min = 9000000, salary_max = 9000000, currency = 'UZS',
         salary_period = 'month', posted_at = now()
   where id in (job1, own_job);
  perform tests.anon();
  assert (select early_access_until is null and source_url is not null
            from public.job_feed where id = job1),
    'an imported vacancy is in early access';
  assert (select early_access_until is not null from public.job_feed where id = own_job),
    'an employer''s premium vacancy is not in early access';
  perform tests.superuser();
  update public.platform_settings
     set value = value || '{"enabled": false}'::jsonb
   where key = 'subscriptions';

  perform tests.login(admin_uid, admin => true);
  perform tests.fails(format('select public.admin_reject_imported_job(%L)', job1), 'not an imported draft');
  perform public.admin_set_import_source_auto_publish(src_auto, false);
  perform public.admin_set_import_source_active(src, false);
  perform tests.superuser();
  assert (select not auto_publish from public.import_sources where id = src_auto), 'auto flag';
  assert (select not is_active from public.import_sources where id = src), 'active flag';

  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
  values (src, '103', md5('d'), 'Farrosh') returning id into post;
  job2 := public.import_vacancy(post, '{"title":"Farrosh","salary_min":3000000}'::jsonb);
  perform tests.login(admin_uid, admin => true);
  perform public.admin_reject_imported_job(job2);
  perform tests.superuser();
  assert not exists (select 1 from public.jobs where id = job2), 'rejected draft kept';
  assert (select status from public.imported_posts where id = post) = 'rejected', 'post not rejected';

  -- Claims are the edge function's alone, and hand each row out once.
  perform tests.login(admin_uid, admin => true);
  perform tests.fails('select * from public.claim_import_posts(1)', 'permission denied');
  perform tests.fails('select * from public.claim_import_sources(5)', 'permission denied');
  perform tests.superuser();
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
  values (src_def, '11', md5('j'), 'Haydovchi kerak'), (src_web, 'h2', md5('k'), 'Sotuvchi kerak');
  select post_id into claimed from public.claim_import_posts(1);
  assert claimed is not null, 'nothing to claim';
  assert (select count(*) from public.claim_import_posts(10)) = 1, 'a claimed post handed out twice';
  assert (select count(*) from public.claim_import_posts(10)) = 0, 'claimed posts handed out again';
  assert (select source_kind from public.claim_import_posts(1)) is null, 'empty queue returned a row';
  -- A claim nobody finished lapses.
  update public.imported_posts set claimed_at = now() - interval '6 minutes' where id = claimed;
  assert (select post_id from public.claim_import_posts(1)) = claimed, 'stale claim not released';

  -- Sources: the active ones that are due, once; src is switched off.
  select count(*) into n from public.claim_import_sources(50);
  assert n = 4, format('due sources claimed: %s', n);
  assert (select count(*) from public.claim_import_sources(50)) = 0, 'a source claimed twice';
  update public.import_sources set last_run_at = now() - interval '31 minutes' where id = src_def;
  assert (select id from public.claim_import_sources(50)) = src_def, 'a due source was not claimed';

  -- The cron's call: only the scheduler may make it, it goes to job-import
  -- next to the function whose URL the deploy writes, with the shared secret
  -- and a timeout longer than a run.
  perform tests.login(admin_uid, admin => true);
  perform tests.fails('select public.kick_job_import()', 'permission denied');
  perform tests.superuser();
  delete from private.app_secrets where name in ('job_import_url', 'telegram_channel_post_url', 'edge_shared_secret');
  assert public.kick_job_import() is null, 'called with no URL configured';
  insert into private.app_secrets (name, value) values
    ('telegram_channel_post_url', 'http://functions:9000/telegram-channel-post'),
    ('edge_shared_secret', 's3cret');
  delete from net.http_request_queue;
  assert public.kick_job_import() is not null, 'not called';
  assert (select url = 'http://functions:9000/job-import'
             and headers->>'x-edge-secret' = 's3cret'
             and timeout_milliseconds = 55000
            from net.http_request_queue), 'wrong call';
  insert into private.app_secrets (name, value) values ('job_import_url', 'https://api.example/functions/v1/job-import');
  delete from net.http_request_queue;
  perform public.kick_job_import();
  assert (select url from net.http_request_queue) = 'https://api.example/functions/v1/job-import', 'explicit URL ignored';
  -- Nothing to do: no call.
  update public.import_sources set is_active = false;
  update public.imported_posts set status = 'not_vacancy' where status = 'new';
  delete from net.http_request_queue;
  assert public.kick_job_import() is null and not exists (select 1 from net.http_request_queue),
    'called with nothing to read';

  perform tests.login(admin_uid, admin => true);
  perform public.admin_delete_import_source(src);
  perform tests.superuser();
  assert not exists (select 1 from public.imported_posts where source_id = src), 'posts outlived the source';
end $$;
