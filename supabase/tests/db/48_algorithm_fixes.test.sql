-- 0151: what the product decides by itself (fraud filter, saved-search towns,
-- recommendation order, candidates of equal score).

do $$
declare
  t text;
  s text[];
begin
  -- Ordinary adverts the filter used to stop.
  foreach t in array array[
    'Xorijiy kompaniyaga operator kerak. Kafolatlangan oylik maosh, bepul tushlik.',
    'Продавец в магазин зарубежных брендов. Гарантируем стабильную зарплату.',
    'Менеджер по гарантии, работа с зарубежными поставщиками',
    'Оператор call-центра, работа по скрипту',
    'Страховые взносы за счёт компании',
    'Водитель. Без предоплаты и без залога',
    'Oldindan toʻlov yoʻq, ish haqi har hafta',
    'Oldindan toʻlovsiz ish',
    'Oylik har oyning 5-sanasida kartaga oʻtkaziladi',
    'Зарплату переводим на карту два раза в месяц',
    'Hisobchi kerak, rezyumeni telegramga tashlang'
  ] loop
    s := public.job_scam_signals(t, 5000000, 'UZS', 'month');
    assert cardinality(s) = 0, format('ordinary advert flagged %s: %s', s, t);
  end loop;

  -- Money sent to a card first.
  foreach t in array array[
    'Ishga olish uchun avval kartaga 300 ming oʻtkazing',
    'Hujjatlar uchun karta raqamiga 200 000 soʻm oʻtkazishingiz kerak',
    'Аввал картага 300 минг сўм ўтказинг',
    'Для брони места переведите 200 000 сум на карту'
  ] loop
    s := public.job_scam_signals(t, 5000000, 'UZS', 'month');
    assert s = array['upfront_fee'], format('card transfer missed %s: %s', s, t);
  end loop;

  -- A favourable phrase does not hide a fee named next to it.
  assert public.job_scam_signals('Oldindan toʻlovsiz! Faqat hujjat uchun pul olinadi', 0, 'UZS', 'month')
    = array['upfront_fee'];
  assert public.job_scam_signals('Chet elga ishga yuboramiz, viza 100% kafolat, kafolatlangan oylik', 0, 'USD', 'month')
    = array['abroad_guarantee'];
end $$;

-- One town, many spellings; another region stays out.
do $$
declare
  co uuid := tests.employer('towns@test.uz');
  u uuid := tests.user('towns-seeker@test.uz');
  j uuid;
  r record;
  n int;
begin
  for r in select * from (values
    ('Toshkent',  'Toshkent shahri',  'Toshkent shahri', 1),
    ('Tashkent',  'Toshkent',         'Toshkent shahri', 1),
    ('Toshkent',  'Chilonzor',        'Toshkent shahri', 1),
    ('Samarkand', 'Samarqand',        'Samarqand',       1),
    ('Toshkent',  'Toshkent viloyati','Toshkent viloyati', 0),
    ('Toshkent',  'Samarqand',        'Samarqand',       0),
    ('Samarqand', 'Urgut',            'Samarqand',       0)
  ) v(wanted, city, region, expected) loop
    delete from public.saved_searches where profile_id = u;
    j := tests.job(co, 'Haydovchi');
    update public.jobs set city = r.city, region = r.region,
           posted_at = now() - interval '1 hour' where id = j;
    insert into public.saved_searches(profile_id, name, keywords, city, last_alerted_at)
      values (u, 'x', 'haydovchi', r.wanted, now() - interval '2 days');
    perform public.run_saved_search_alerts();
    select count(*) into n from public.notifications
      where recipient_id = u and data->>'job_id' = j::text;
    assert n = r.expected, format('search "%s", vacancy "%s": %s', r.wanted, r.city, n);
    update public.jobs set status = 'closed' where id = j;
  end loop;
end $$;

do $$
begin
  assert public.location_match_score('Toshkent shahri', null, 'Toshkent', null, null, 'Tashkent') = 3;
  assert public.location_match_score('Farg''ona', null, 'Fargʻona', null, null, 'Fergana') = 3;
  assert public.location_match_score('Samarqand', null, 'Samarqand', null, null, 'Tashkent') = 0;
end $$;

-- A driver sees driving work first, the nearest of it on top, then the rest.
do $$
declare
  co uuid := tests.employer('trade@test.uz');
  u uuid := tests.user('trade-seeker@test.uz');
  near_other uuid := tests.job(co, 'Kassir');
  far_own uuid := tests.job(co, 'Haydovchi');
  near_own uuid := tests.job(co, 'Haydovchi');
  want uuid[] := array[near_own, far_own, near_other];
  got uuid[];
begin
  update public.jobs set region = 'Toshkent shahri', city = 'Toshkent' where id in (near_other, near_own);
  update public.jobs set region = 'Samarqand', city = 'Samarqand' where id = far_own;
  update public.profiles set headline = 'haydovchi', desired_region = 'Toshkent shahri', city = 'Toshkent' where id = u;
  perform tests.login(u);
  got := array(select id from public.local_recommended_jobs('Toshkent shahri'));
  assert got = want, format('by area: %s', got);
  got := array(select id from public.recommended_jobs());
  assert got = want, format('by résumé: %s', got);
  perform tests.superuser();
end $$;

-- Equal candidates: the one who applied somewhere last comes first, so nobody
-- is left out of the 24 for the letter their name starts with.
do $$
declare
  co uuid := tests.employer('equal@test.uz');
  other uuid := tests.employer('equal-other@test.uz');
  a uuid := tests.user('anvar@test.uz');
  z uuid := tests.user('zafar@test.uz');
  j uuid := tests.job(co, 'Haydovchi');
  names text[];
begin
  update public.profiles set full_name = 'Anvar', headline = 'haydovchi', is_open_to_work = true, role = 'job_seeker' where id = a;
  update public.profiles set full_name = 'Zafar', headline = 'haydovchi', is_open_to_work = true, role = 'job_seeker' where id = z;
  insert into public.applications(job_id, applicant_id, applied_at)
    values (tests.job(other, 'Haydovchi'), z, now() + interval '1 minute');
  perform tests.login(tests.owner_of(co));
  names := array(select full_name from public.recommended_candidates(j));
  assert names = array['Zafar', 'Anvar'], format('order: %s', names);
  perform tests.superuser();
end $$;
