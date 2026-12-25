-- 0160: the pay estimate and the region read from an advert's text.
do $$
declare
  x record; i int; co uuid; j uuid; bare uuid; part uuid; far uuid; r record;
  owner_uid uuid;
begin
  perform tests.superuser();
  for x in select * from (values
      ('Namanganda haydovchi kerak', 'Namangan'), ('Работа в Андижане', 'Andijon'),
      ('Chilonzordagi doʻkonga sotuvchi', 'Toshkent shahri'), ('Mirzo Ulugʻbek tumani', 'Toshkent shahri'),
      ('Navoiy koʻchasi 12', null), ('Asaka bank yonida', null), ('Samarqand darvoza', null),
      ('Toshkent va Buxoro filiallari', null), ('ул. Самарканд', null), ('Oylik kelishiladi', null), (null, null)) v(t, want) loop
    assert public.uz_region_in_text(x.t) is not distinct from x.want, format('%s → %s', x.t, public.uz_region_in_text(x.t));
  end loop;

  -- Six cooks in Buxoro at 4-9 mln; one chain with ten adverts counts once.
  for i in 1..6 loop
    co := tests.employer('pay' || i || '@test.uz', 'Oshxona ' || i);
    j := tests.job(co, 'Oshpaz');
    perform tests.superuser();
    update public.jobs set region = 'Buxoro', salary_min = (3 + i) * 1000000, salary_max = (3 + i) * 1000000, currency = 'UZS', salary_period = 'month' where id = j;
  end loop;
  for i in 1..9 loop
    j := tests.job(co, 'Повар');
    perform tests.superuser();
    update public.jobs set region = 'Buxoro', salary_min = 9000000, salary_max = null, currency = 'UZS', salary_period = 'month' where id = j;
  end loop;
  bare := tests.job(co, 'Oshpaz yordamchisi'); part := tests.job(co, 'Oshpaz'); far := tests.job(co, 'Oshpaz');
  perform tests.superuser();
  update public.jobs set region = 'Buxoro', salary_min = null, salary_max = null, salary_period = 'month' where id in (bare, part);
  update public.jobs set job_type = 'part_time' where id = part;
  update public.jobs set region = 'Xorazm', salary_min = null, salary_max = null, salary_period = 'month' where id = far;
  perform public.refresh_pay_stats();

  owner_uid := tests.owner_of(co);
  perform tests.anon();
  select * into r from public.job_pay_estimates(array[bare]);
  assert r.job_id = bare and r.local and r.employers = 6 and r.low = 5300000 and r.high = 7800000, format('estimate %s', r);
  assert (select not local from public.job_pay_estimates(array[far])), 'no local market: the country';
  assert not exists (select 1 from public.job_pay_estimates(array[part, j])), 'part time and a stated pay get none';
  perform tests.fails('select * from public.pay_stats', 'permission denied');
  perform tests.login(owner_uid);
  perform tests.fails('select public.refresh_pay_stats()', 'permission denied');
end $$;
