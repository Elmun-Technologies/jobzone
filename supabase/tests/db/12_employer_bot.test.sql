-- The employer bot (0113): a draft read from a chat is published under the
-- chat's company, as the employer, through the same guards as the web form.

do $$
declare
  company  uuid := tests.employer('bot-boss@test.uz', 'Bot Co');
  boss     uuid := tests.owner_of(company);
  seeker   uuid := tests.user('bot-seeker@test.uz');
  phoned   uuid := tests.user('bot-phone@test.uz');
  cat      text := (select slug from public.job_categories where is_active is not false
                     order by sort_order limit 1);
  good     jsonb;
  d        uuid;
  r        jsonb;
  t        text;
  job      public.jobs%rowtype;
begin
  good := jsonb_build_object(
    'title', 'Kassir', 'region', 'Samarqand', 'city', 'Samarqand',
    'category', cat, 'job_type', 'full_time', 'salary_min', 4000000,
    'salary_max', 5000000, 'currency', 'UZS', 'salary_period', 'month',
    'description', 'Supermarketga kassir kerak.', 'requirements', null,
    'contact_phone', '+998901112233', 'contact_telegram', null);

  -- Nobody but the service role reaches drafts or the bot's functions.
  perform tests.login(boss);
  perform tests.fails($q$select * from public.telegram_job_drafts$q$, 'permission denied');
  perform tests.fails($q$select public.telegram_bot_account('1')$q$, 'permission denied');
  perform tests.fails($q$select public.telegram_link_by_phone('1', '998901112233')$q$,
    'permission denied');
  perform tests.fails(
    $q$select public.telegram_bot_publish(gen_random_uuid(), '1')$q$, 'permission denied');
  perform tests.anon();
  perform tests.fails($q$select public.telegram_bot_account('1')$q$, 'permission denied');

  -- An unlinked chat: its draft cannot be published from the bot.
  perform tests.superuser();
  insert into public.telegram_job_drafts (chat_id, source_text, vacancy)
  values ('5001', 'kassir kerak', good) returning id into d;
  perform set_config('role', 'service_role', true);
  assert public.telegram_bot_account('5001') = '{"linked": false}'::jsonb, 'unlinked account';
  r := public.telegram_bot_publish(d, '5001');
  assert r->>'status' = 'not_linked', format('unlinked publish: %s', r);

  -- Linking by phone: only a confirmed phone of an account counts.
  perform tests.superuser();
  update auth.users set phone = '998935556677', phone_confirmed_at = null where id = phoned;
  perform set_config('role', 'service_role', true);
  t := public.telegram_link_by_phone('5002', '+998 93 555-66-77', 'someone');
  assert t = 'no_account', format('unconfirmed phone linked: %s', t);
  perform tests.superuser();
  update auth.users set phone_confirmed_at = now() where id = phoned;
  perform set_config('role', 'service_role', true);
  t := public.telegram_link_by_phone('5002', '+998 93 555-66-77', 'someone');
  assert t = 'linked', format('confirmed phone: %s', t);
  assert public.telegram_link_by_phone('5003', '12', null) = 'invalid', 'junk phone';
  assert public.telegram_link_by_phone('5003', '998900000000', null) = 'no_account',
    'a phone nobody has';
  perform tests.superuser();
  assert (select profile_id from public.telegram_links where telegram_chat_id = '5002') = phoned,
    'the chat is not linked to the phone''s account';

  -- A linked seeker without a company: no publishing yet.
  insert into public.telegram_links (profile_id, telegram_chat_id) values (seeker, '5004');
  insert into public.telegram_job_drafts (chat_id, source_text, vacancy)
  values ('5004', 'kassir kerak', good) returning id into d;
  perform set_config('role', 'service_role', true);
  assert (public.telegram_bot_account('5004')->>'company_id') is null, 'seeker has a company';
  r := public.telegram_bot_publish(d, '5004');
  assert r->>'status' = 'no_company', format('seeker publish: %s', r);

  -- The employer's chat.
  perform tests.superuser();
  insert into public.telegram_links (profile_id, telegram_chat_id) values (boss, '5005');
  perform set_config('role', 'service_role', true);
  r := public.telegram_bot_account('5005');
  assert (r->>'company_id')::uuid = company and r->>'company_name' = 'Bot Co'
         and (r->>'company_blocked')::boolean = false, format('employer account: %s', r);

  -- A draft without pay, place or trade stays a draft.
  perform tests.superuser();
  insert into public.telegram_job_drafts (chat_id, source_text, vacancy)
  values ('5005', 'kassir kerak', jsonb_build_object('title', 'Kassir', 'category', 'no-such'))
  returning id into d;
  perform set_config('role', 'service_role', true);
  r := public.telegram_bot_publish(d, '5005');
  assert r->>'status' = 'incomplete'
         and r->'missing' = '["salary", "place", "category"]'::jsonb, format('incomplete: %s', r);

  -- Another chat cannot publish this chat's draft.
  perform tests.superuser();
  insert into public.telegram_job_drafts (chat_id, source_text, vacancy)
  values ('5005', 'kassir kerak 4-5 mln samarqand', good) returning id into d;
  perform set_config('role', 'service_role', true);
  r := public.telegram_bot_publish(d, '5002');
  assert r->>'status' = 'gone', format('a foreign chat published: %s', r);

  -- Published: an open job of the company, posted by the employer.
  r := public.telegram_bot_publish(d, '5005');
  assert r->>'status' = 'published', format('publish: %s', r);
  perform tests.superuser();
  select * into job from public.jobs where id = (r->>'job_id')::uuid;
  assert job.company_id = company and job.posted_by = boss and job.status = 'open'
         and job.title = 'Kassir' and job.region = 'Samarqand' and job.salary_min = 4000000
         and job.salary_max = 5000000 and job.category_id is not null
         and job.contact_phone = '+998901112233' and job.show_phone_on_listing
         and job.first_published_at is not null and job.source_name is null,
         'the published job is wrong';
  assert (select status = 'published' and job_id = job.id and profile_id = boss
            from public.telegram_job_drafts where id = d), 'draft not marked published';
  assert coalesce(current_setting('request.jwt.claims', true), '') = '',
    'the employer''s claims leaked out of the function';
  assert exists (select 1 from public.job_feed where id = job.id), 'not in job_feed';

  -- A second tap does nothing.
  perform set_config('role', 'service_role', true);
  r := public.telegram_bot_publish(d, '5005');
  assert r->>'status' = 'already' and (r->>'job_id')::uuid = job.id, format('second tap: %s', r);

  -- Paid listings on: the company's second vacancy waits as a draft.
  perform tests.superuser();
  update public.platform_settings set value = '{"required": true}' where key = 'listing_payment';
  insert into public.telegram_job_drafts (chat_id, source_text, vacancy)
  values ('5005', 'yana kassir', good) returning id into d;
  perform set_config('role', 'service_role', true);
  r := public.telegram_bot_publish(d, '5005');
  assert r->>'status' = 'payment', format('paid listing: %s', r);
  perform tests.superuser();
  assert (select status from public.jobs where id = (r->>'job_id')::uuid) = 'draft',
    'a charged vacancy went live';
  update public.platform_settings set value = '{"required": false}' where key = 'listing_payment';

  -- A blocked company cannot publish (an admin's block: the moderation flag).
  perform set_config('app.moderating', '1', true);
  update public.companies set blocked_at = now() where id = company;
  perform set_config('app.moderating', '', true);
  insert into public.telegram_job_drafts (chat_id, source_text, vacancy)
  values ('5005', 'yana kassir', good) returning id into d;
  perform set_config('role', 'service_role', true);
  r := public.telegram_bot_publish(d, '5005');
  assert r->>'status' = 'blocked', format('blocked company: %s', r);

  -- A day-old draft is gone.
  perform tests.superuser();
  perform set_config('app.moderating', '1', true);
  update public.companies set blocked_at = null where id = company;
  perform set_config('app.moderating', '', true);
  insert into public.telegram_job_drafts (chat_id, source_text, vacancy, created_at)
  values ('5005', 'eski', good, now() - interval '2 days') returning id into d;
  perform set_config('role', 'service_role', true);
  r := public.telegram_bot_publish(d, '5005');
  assert r->>'status' = 'gone', format('stale draft: %s', r);
  perform tests.superuser();
end $$;
