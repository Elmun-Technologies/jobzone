-- The daily-work channel, and adverts that end with their day (0164).
do $$
declare
  admin_uid uuid := tests.user('dw-admin@test.uz');
  co uuid := tests.employer('dw-emp@test.uz', 'Baraka');
  cat uuid := (select id from public.job_categories order by id limit 1);
  today date := (now() at time zone 'Asia/Tashkent')::date;
  day uuid; shift uuid; month uuid; gone uuid; src uuid; p uuid; j1 uuid; j2 uuid;
  dated uuid; tomorrow uuid; taken uuid; lasting uuid; range uuid; own uuid; cat_ch uuid;
  got text; ad jsonb;
begin
  -- ── The channel ──
  update public.jobs set status = 'closed' where status in ('open', 'draft');
  delete from public.telegram_channels;
  day := tests.job(co, 'Yukchi'); shift := tests.job(co, 'Ofitsiant');
  month := tests.job(co, 'Kassir'); gone := tests.job(co, 'Kechagi');
  update public.jobs set salary_min = 200000, salary_max = null where id in (day, shift, gone);
  update public.jobs set salary_period = 'day', region = 'Samarqand', category_id = cat where id = day;
  update public.jobs set salary_period = 'shift', region = 'Andijon' where id = shift;
  update public.jobs set salary_period = 'month', region = 'Samarqand' where id = month;
  update public.jobs set salary_period = 'day', expires_at = now() - interval '1 minute' where id = gone;

  perform tests.login(admin_uid, admin => true);
  perform public.admin_upsert_telegram_channel(null, null, null, '@main', 'Asosiy', true, 'uz');
  perform public.admin_upsert_telegram_channel(null, null, 'Samarqand', '@sam', 'Samarqand', true, 'uz');
  perform public.admin_upsert_telegram_channel(null, null, null, '@kunlik', 'Kunlik', true, 'uz', true);
  perform public.admin_upsert_telegram_channel(null, null, 'Samarqand', '@kunlik_sam', 'Kunlik S', true, 'uz', true);
  perform tests.fails($q$select public.admin_upsert_telegram_channel(null, null, null, '@k2', null, true, 'uz', true)$q$, 'duplicate key');
  perform tests.fails($q$select public.admin_upsert_telegram_channel(null, null, null, '@m2', null, true, 'uz')$q$, 'duplicate key');
  perform tests.fails(format($q$select public.admin_upsert_telegram_channel(null, %L, null, '@k3', null, true, 'uz', true)$q$, cat), 'every trade');
  perform tests.login(tests.owner_of(co));
  perform tests.fails($q$select public.admin_upsert_telegram_channel(null, null, null, '@k4', null, true, 'uz', true)$q$, 'admin only');
  perform tests.anon();
  assert tests.count('select 1 from public.telegram_channels where daily') = 2, 'visitors do not see the daily channels';
  perform tests.superuser();
  perform set_config('role', 'service_role', true);
  select string_agg(chat_id || case when is_main then '*' else '' end || ': ' || t, '; ' order by chat_id) into got from (
    select chat_id, is_main, string_agg(job->>'title', ', ' order by job->>'title') as t
      from public.claim_channel_posts() group by chat_id, is_main) x;
  assert got = '@kunlik: Ofitsiant, Yukchi; @kunlik_sam: Yukchi; @main*: Kassir, Ofitsiant, Yukchi; @sam: Kassir, Yukchi',
    format('routing: %s', got);
  perform tests.superuser();

  -- ── The last day of work ──
  insert into public.import_sources (kind, handle, title, auto_publish) values ('telegram', 'dw_kunlik', 'Kunlik UZ', true) returning id into src;
  insert into public.imported_posts (source_id, external_id, raw_text, text_hash, status, posted_at)
  values (src, 'dw-1', 'Ertaga ishchi kerak', 'dw-1', 'new', now()) returning id into p;
  assert (select c.posted_at is not null from public.claim_import_posts(10) c where c.post_id = p), 'the reader is not told when it was posted';
  ad := '{"title":"Ishchi","salary_min":200000,"salary_period":"day","contact_phone":"+998901112233"}';

  assert public.import_vacancy(p, ad || jsonb_build_object('last_day', today - 1)) is null, 'yesterday''s work was listed';
  assert (select status = 'rejected' and reason like 'stale:%' from public.imported_posts where id = p), 'not marked stale';

  j1 := public.import_vacancy(p, ad || jsonb_build_object('last_day', today));
  assert (select status = 'open' and expires_at = (today + 1)::timestamp at time zone 'Asia/Tashkent'
            from public.jobs where id = j1), 'today''s work does not end tonight';
  assert public.import_vacancy(p, ad || jsonb_build_object('last_day', today)) = j1, 'a repost of the same day';
  assert public.import_vacancy(p, ad) = j1, 'a repost that leaves the day out';
  j2 := public.import_vacancy(p, ad || jsonb_build_object('last_day', today + 1));
  assert j2 <> j1, 'tomorrow''s work was taken for a repost of today''s';
  -- Both are over: the same employer needs people again.
  update public.jobs set expires_at = now() - interval '1 hour' where id in (j1, j2);
  j1 := public.import_vacancy(p, ad);
  assert j1 <> j2 and (select expires_at > now() + interval '29 days' from public.jobs where id = j1), 'an expired advert stood for a new one';
  -- No date, or one nobody could mean.
  j2 := public.import_vacancy(p, ad || '{"title":"Boshqa ish","last_day":"24-dekabr"}');
  assert (select expires_at > now() + interval '29 days' from public.jobs where id = j2), 'an unreadable day';
  j2 := public.import_vacancy(p, ad || '{"title":"Uzoq ish","last_day":"2999-01-01"}');
  assert (select expires_at < now() + interval '31 days' from public.jobs where id = j2), 'a far day';

  -- ── The ones already open ──
  update public.jobs set status = 'closed' where status = 'open';
  dated := tests.job(co, 'Sana'); tomorrow := tests.job(co, 'Ertaga'); taken := tests.job(co, 'Toldi');
  lasting := tests.job(co, 'Doimiy'); range := tests.job(co, 'Oraliq'); own := tests.job(co, 'Oziniki');
  update public.jobs set source_name = 'Kunlik UZ', source_url = 'https://t.me/dw/1',
         created_at = '2026-12-23 10:00+05', expires_at = '2099-01-01' where company_id = co and status = 'open';
  update public.jobs set description = 'Ertaga 2 ta ishchi kerak. Ish kuni: 24-dekabr, payshanba.' where id = dated;
  update public.jobs set description = 'Ish kuni: ertaga. Ish vaqti: 9:00-19:00.' where id = tomorrow;
  update public.jobs set description = 'Kafel tashish. Holat: toʻldi.' where id = taken;
  update public.jobs set description = 'Ish kuni: har kuni. Bugun kelgan nomzodlar bugundan ishga olinadi.' where id = lasting;
  update public.jobs set description = 'Ish davri: 27-dekabrdan 1-yanvarga qadar' where id = range;
  update public.jobs set description = 'Ish kuni: 24-dekabr', source_name = null, source_url = null where id = own;
  assert private.expire_dated_imports() = 3, 'wrong number of dated adverts';
  assert (select expires_at from public.jobs where id = dated) = '2026-12-25 00:00+05', 'the stated day';
  assert (select expires_at from public.jobs where id = tomorrow) = '2026-12-25 00:00+05', 'the day after posting';
  assert (select expires_at <= now() from public.jobs where id = taken), 'a filled advert is still listed';
  assert (select count(*) from public.jobs where id in (lasting, range, own) and expires_at = '2099-01-01') = 3, 'a lasting job was ended';
  perform tests.login(admin_uid, admin => true);
  perform tests.fails('select private.expire_dated_imports()', 'permission denied');
end $$;
