-- Vacancies with no stated pay (0162): the open ones are closed without a
-- message to anybody, and the import opens no new ones.
do $$
declare
  admin_uid uuid := tests.user('np-admin@test.uz');
  seeker uuid := tests.user('np-seeker@test.uz');
  co uuid := tests.employer('np-emp@test.uz', 'Baraka');
  src uuid; review uuid; p uuid; j uuid; j2 uuid;
  bare uuid; zero uuid; only_min uuid; only_max uuid; draft uuid; old_close uuid; imported uuid;
  n int;
begin
  -- ── The open ones ──
  update public.jobs set status = 'closed' where status = 'open';
  bare := tests.job(co, 'Kelishilgan'); zero := tests.job(co, 'Nol');
  only_min := tests.job(co, 'Faqat dan'); only_max := tests.job(co, 'Faqat gacha');
  draft := tests.job(co, 'Qoralama', 'draft'); old_close := tests.job(co, 'Yopilgan', 'closed');
  imported := tests.job(co, 'Kanaldan');
  update public.jobs set salary_min = null, salary_max = null where id in (bare, draft, old_close, imported);
  update public.jobs set salary_min = 0, salary_max = 0 where id = zero;
  update public.jobs set salary_max = null where id = only_min;
  update public.jobs set salary_min = null where id = only_max;
  update public.jobs set source_name = 'Kanal', source_url = 'https://t.me/kanal/1' where id = imported;
  -- Someone is waiting for an answer from two of them.
  insert into public.applications (job_id, applicant_id) values (bare, seeker), (only_min, seeker);

  -- Every channel a message could leave by is configured, as on the server.
  delete from private.app_secrets where name in ('notify_dispatch_url', 'telegram_channel_post_url', 'edge_shared_secret');
  insert into private.app_secrets (name, value) values
    ('notify_dispatch_url', 'http://functions:9000/notify-dispatch'),
    ('telegram_channel_post_url', 'http://functions:9000/telegram-channel-post'),
    ('edge_shared_secret', 's3cret');
  delete from public.notifications;
  delete from net.http_request_queue;

  assert private.close_no_pay_jobs() = 3, 'wrong number closed';
  assert (select count(*) from public.jobs where id in (bare, zero, imported) and status = 'closed') = 3, 'a no-pay vacancy is still open';
  assert (select count(*) from public.jobs where id in (only_min, only_max) and status = 'open') = 2, 'a stated pay was closed';
  assert (select status from public.jobs where id = draft) = 'draft', 'a draft was touched';
  assert (select array_agg(job_id order by job_id) from private.no_pay_closed)
       = (select array_agg(id order by id) from unnest(array[bare, zero, imported]) id), 'the record is not what was closed';
  assert (select count(*) from public.applications where job_id = bare) = 1, 'an application was lost';
  assert not exists (select 1 from public.notifications), 'closing notified somebody';
  assert not exists (select 1 from net.http_request_queue), 'closing called a function';
  assert private.close_no_pay_jobs() = 0, 'closed twice';

  -- The switch is back on: an employer who closes a vacancy still tells the
  -- people waiting (0078).
  update public.jobs set status = 'closed' where id = only_min;
  assert (select count(*) from public.notifications where recipient_id = seeker and data->>'event' = 'job_closed') = 1,
    'the applicants'' notice stayed off';

  -- The undo in the migration's header: exactly those rows, and no posts.
  delete from net.http_request_queue;
  alter table public.jobs disable trigger trg_telegram_channel_dispatch;
  update public.jobs set status = 'open'
   where status = 'closed' and id in (select job_id from private.no_pay_closed);
  alter table public.jobs enable trigger trg_telegram_channel_dispatch;
  assert (select count(*) from public.jobs where id in (bare, zero, imported) and status = 'open') = 3, 'not reopened';
  assert (select count(*) from public.jobs where id in (old_close, only_min) and status = 'closed') = 2, 'the undo opened another vacancy';
  assert not exists (select 1 from net.http_request_queue), 'the undo posted to the channels';
  perform private.close_no_pay_jobs();

  -- Nobody but the server.
  perform tests.login(admin_uid, admin => true);
  perform tests.fails('select private.close_no_pay_jobs()', 'permission denied');
  perform tests.fails('select * from private.no_pay_closed', 'permission denied');

  -- ── The import ──
  src := public.admin_upsert_import_source(null, 'telegram', 'np_kanal', 'Kanal');
  review := public.admin_upsert_import_source(null, 'telegram', 'np_review', 'Kanal 2', null, null, false);
  perform tests.superuser();
  select count(*) into n from public.companies;
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (src, '1', md5('np1'), 'Pardachi kerak, oylik kelishiladi') returning id into p;
  j := public.import_vacancy(p, jsonb_build_object('title', 'Pardachi', 'company_name', 'Yangi Uy', 'contact_phone', '+998901112201'));
  assert j is null, 'an advert without pay was imported';
  assert (select status = 'rejected' and reason = 'no_pay' and job_ids = '{}' from public.imported_posts where id = p), 'rejection not explained';
  assert (select count(*) from public.companies) = n, 'a rejected advert left a company';
  assert coalesce(current_setting('app.importing', true), '') = '', 'the import flag stayed on';
  assert public.import_vacancy(p, jsonb_build_object('title', 'Pardachi', 'contact_phone', '+998901112201',
    'salary_min', 0, 'salary_max', 0)) is null, 'zero counted as a pay';

  -- With a figure, even one, it opens as before; also after a refusal, and
  -- although a closed no-pay copy of it exists.
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (src, '2', md5('np2'), 'Pardachi kerak, 4 mln') returning id into p;
  j := public.import_vacancy(p, jsonb_build_object('title', 'Pardachi', 'contact_phone', '+998901112201', 'salary_max', 4000000));
  assert (select status from public.jobs where id = j) = 'open', 'a stated pay did not open';
  assert (select status from public.imported_posts where id = p) = 'imported', 'post not marked';
  -- That vacancy as it was before the rule: no pay, closed by the migration.
  update public.jobs set salary_max = null where id = j;
  assert private.close_no_pay_jobs() = 1, 'an imported one was not closed';
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (src, '3', md5('np3'), 'Pardachi kerak, 5 mln') returning id into p;
  j2 := public.import_vacancy(p, jsonb_build_object('title', 'Pardachi', 'contact_phone', '+998901112201', 'salary_min', 5000000));
  assert j2 <> j and (select status from public.jobs where id = j2) = 'open', 'the closed one swallowed the repost';
  assert (select status from public.imported_posts where id = p) = 'imported', 'the repost was called a duplicate';

  -- A draft held from before the rule: it cannot be published, and does not
  -- swallow the repost either.
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (review, '4', md5('np4'), 'Bogʻbon kerak') returning id into p;
  j := public.import_vacancy(p, jsonb_build_object('title', 'Bogʻbon', 'contact_phone', '+998901112202', 'salary_min', 3000000));
  assert (select status from public.jobs where id = j) = 'draft', 'not held';
  update public.jobs set salary_min = null where id = j;
  perform tests.login(admin_uid, admin => true);
  perform tests.fails(format('select public.admin_publish_imported_job(%L)', j), 'no_pay');
  perform tests.superuser();
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (review, '5', md5('np5'), 'Bogʻbon kerak, 3 mln') returning id into p;
  j2 := public.import_vacancy(p, jsonb_build_object('title', 'Bogʻbon', 'contact_phone', '+998901112202', 'salary_min', 3000000));
  assert j2 <> j, 'the no-pay draft swallowed the repost';
  perform tests.login(admin_uid, admin => true);
  perform public.admin_publish_imported_job(j2);
  assert (select status from public.jobs where id = j2) = 'open', 'a draft with pay did not publish';
end $$;
