-- Imported vacancies whose day's pay was listed as a monthly salary (0163).
do $$
declare
  co uuid := tests.employer('dp-emp@test.uz', 'Baraka');
  admin_uid uuid := tests.user('dp-admin@test.uz');
  waiter uuid; short uuid; cyr uuid; junk uuid; pupil uuid; euro uuid; stated uuid; twice uuid;
  own uuid; month uuid; usd uuid; day uuid; draft uuid;
  src uuid; r record; got text;
begin
  update public.jobs set status = 'closed' where status in ('open', 'draft');
  delete from private.no_pay_closed; delete from private.daily_pay_fixed;
  waiter := tests.job(co, 'Ofitsiant'); short := tests.job(co, 'Somsa tuguvchi'); cyr := tests.job(co, 'Кассир');
  junk := tests.job(co, 'Povar'); pupil := tests.job(co, 'Rus tili ustozi'); euro := tests.job(co, 'Консультант');
  stated := tests.job(co, 'Farrosh'); twice := tests.job(co, 'Barmen'); own := tests.job(co, 'Yordamchi');
  month := tests.job(co, 'Sotuvchi'); usd := tests.job(co, 'Dispetcher'); day := tests.job(co, 'Yukchi');
  draft := tests.job(co, 'Hostes', 'draft');
  update public.jobs set source_name = 'Kanal', source_url = 'https://t.me/kanal/1', currency = 'UZS',
         salary_period = 'month', salary_min = 180000, salary_max = null, description = 'Ish vaqti 10:00-22:00'
   where company_id = co and id <> own;
  update public.jobs set salary_min = 180000, salary_max = null, currency = 'UZS', salary_period = 'month' where id = own;
  update public.jobs set salary_min = 120, salary_max = 180 where id = short;
  update public.jobs set salary_max = 250000, description = 'График 6/1, зарплата 1 раз в неделю' where id = cyr;
  update public.jobs set salary_min = 3600, salary_max = 8000 where id = junk;
  update public.jobs set description = 'Зарплата 180 тыс. ЕВРО' where id = euro;
  update public.jobs set salary_min = 4000000 where id = month;
  update public.jobs set salary_min = 300, currency = 'USD' where id = usd;
  update public.jobs set salary_period = 'day' where id = day;
  src := (select id from public.import_sources limit 1);
  insert into public.imported_posts (source_id, external_id, raw_text, text_hash, status, job_ids) values
    (src, 'dp-1', 'Farrosh. Oyiga 180 000 soʻm', 'dp-1', 'imported', array[stated]),
    (src, 'dp-2', 'Barmen 180 000. Maosh oyiga 2 marta beriladi', 'dp-2', 'imported', array[twice]);

  delete from net.http_request_queue;
  select * into r from private.settle_import_pay();
  select string_agg(title, ', ' order by title) into got from public.jobs
   where company_id = co and status in ('open', 'draft') and salary_period = 'day';
  assert got = 'Barmen, Hostes, Ofitsiant, Somsa tuguvchi, Yukchi, Кассир', format('a day''s pay: %s', got);
  assert (select salary_min = 120000 and salary_max = 180000 from public.jobs where id = short), 'the thousands were not read';
  assert (select salary_max = 250000 from public.jobs where id = cyr), 'a figure changed';
  assert (select status from public.jobs where id = draft) = 'draft', 'a draft was opened';
  assert (select array_agg(job_id order by job_id) from private.no_pay_closed)
       = (select array_agg(id order by id) from unnest(array[junk, pupil, euro, stated]) id), 'closed the wrong ones';
  assert (select bool_and(status = 'open' and salary_period = 'month') from public.jobs where id in (own, month, usd)),
    'an employer''s own vacancy, a real monthly wage or dollars were touched';
  assert r.daily = 5 and r.closed = 4, format('counts: %s', r);
  assert not exists (select 1 from net.http_request_queue), 'it messaged somebody';

  select * into r from private.settle_import_pay();
  assert r.daily = 0 and r.closed = 0, 'not settled in one go';

  -- The undo in the migration's header.
  update public.jobs j set salary_period = f.salary_period, salary_min = f.salary_min, salary_max = f.salary_max
    from private.daily_pay_fixed f where f.job_id = j.id;
  assert (select salary_min = 120 and salary_period = 'month' from public.jobs where id = short), 'not undone';

  perform tests.login(admin_uid, admin => true);
  perform tests.fails('select * from private.settle_import_pay()', 'permission denied');
  perform tests.fails('select * from private.daily_pay_fixed', 'permission denied');
end $$;
