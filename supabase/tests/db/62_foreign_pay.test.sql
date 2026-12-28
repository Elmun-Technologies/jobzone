-- Imported vacancies whose pay was quoted in euros or roubles (0165).
do $$
declare
  co uuid := tests.employer('fp-emp@test.uz', 'Baraka');
  admin_uid uuid := tests.user('fp-admin@test.uz');
  euro uuid; range uuid; sign uuid; rouble uuid; raw uuid; day uuid;
  dollar uuid; bonus uuid; cook uuid; larger uuid; own uuid; src uuid; n int;
begin
  update public.jobs set status = 'closed' where status in ('open', 'draft');
  delete from private.no_pay_closed; delete from private.daily_pay_fixed;
  euro := tests.job(co, 'Avtotexnik'); range := tests.job(co, 'Quruvchi'); sign := tests.job(co, 'Analyst');
  rouble := tests.job(co, 'Программист'); raw := tests.job(co, 'Haydovchi'); day := tests.job(co, 'Yukchi');
  dollar := tests.job(co, 'Dispetcher'); bonus := tests.job(co, 'Recruiter'); cook := tests.job(co, 'Yevro povar');
  larger := tests.job(co, 'Manager'); own := tests.job(co, 'Tarjimon');
  update public.jobs set source_name = 'Kanal', source_url = 'https://t.me/kanal/1', currency = 'USD',
         salary_period = 'month', salary_min = 1300, salary_max = null, description = 'Oylik maosh 1 300 yevro (netto)'
   where company_id = co;
  update public.jobs set source_name = null, source_url = null where id = own;
  update public.jobs set salary_min = 1400, salary_max = 1500, description = 'Maosh 1400–1500 yevro.' where id = range;
  update public.jobs set salary_min = null, salary_max = 3000, description = 'up to €3,000 per month' where id = sign;
  update public.jobs set salary_min = 200000, salary_max = 280000, currency = 'UZS',
         description = 'от 200 000 до 280 000 ₽ за месяц' where id = rouble;
  update public.jobs set salary_min = 2500, description = 'Fura haydovchisi' where id = raw;
  update public.jobs set salary_min = 200000, currency = 'UZS', salary_period = 'day', description = '€200' where id = day;
  insert into private.daily_pay_fixed values (day, 'month', 200, null);
  update public.jobs set description = 'Maosh $1300 (1300 euro emas)' where id = dollar;
  update public.jobs set description = 'Maosh 1300. Bonus 200 yevro' where id = bonus;
  update public.jobs set salary_min = 5000000, currency = 'UZS', description = 'Yevro 5 000 000 soʻm' where id = cook;
  update public.jobs set description = 'Byudjet 21 300 yevro, 1 300 000 rubl' where id = larger;
  src := (select id from public.import_sources limit 1);
  insert into public.imported_posts (source_id, external_id, raw_text, text_hash, status, job_ids) values
    (src, 'fp-1', 'Fura haydovchisi. 2.500 EUR', 'fp-1', 'imported', array[raw]);

  delete from net.http_request_queue;
  n := private.close_foreign_pay();
  assert (select array_agg(id order by id) from public.jobs where company_id = co and status = 'closed')
       = (select array_agg(id order by id) from unnest(array[euro, range, sign, rouble, raw, day]) id),
    format('closed the wrong ones: %s', (select string_agg(title, ', ') from public.jobs where company_id = co and status = 'closed'));
  assert n = 6 and (select count(*) from private.no_pay_closed) = 6, format('not recorded: %s', n);
  assert not exists (select 1 from net.http_request_queue), 'it messaged somebody';
  assert private.close_foreign_pay() = 0, 'not closed in one go';

  perform tests.login(admin_uid, admin => true);
  perform tests.fails('select private.close_foreign_pay()', 'permission denied');
end $$;
