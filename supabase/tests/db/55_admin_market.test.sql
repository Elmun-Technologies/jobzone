-- 0158: every vacancy lands in a trade, and the rows add up.
do $$
declare
  admin_uid uuid := tests.user('market-admin@test.uz');
  co uuid := tests.employer('market-co@test.uz', 'Bozor Co');
  boss uuid := tests.owner_of(co);
  s1 uuid := tests.user('market-s@test.uz');
  d date := (now() at time zone 'Asia/Tashkent')::date;
  before int; r jsonb; x record; j uuid;
begin
  perform tests.superuser();
  for x in select * from (values
      ('Haydovchi (Isuzu)', 'Haydovchi'), ('Водитель категории B', 'Haydovchi'), ('Yuk mashina haydovchisi', 'Haydovchi'),
      ('Oshpaz yordamchisi', 'Oshpaz'), ('Повар-универсал', 'Oshpaz'), ('Грузчик', 'Yuk tashuvchi'),
      ('Sotuv menejeri', 'Sotuv menejeri va savdo vakili'), ('Продавец-консультант', 'Sotuvchi'), ('Sotuvchi-kassir', 'Kassir'),
      ('Уборщица', 'Farrosh'), ('Охранник', 'Qorovul va xavfsizlik'), ('Сварщик', 'Payvandchi'), ('Швея', 'Tikuvchi'),
      ('Oʻqituvchi', 'Oʻqituvchi va trener'), ('Boʻyoqchi', 'Boʻyoqchi va suvoqchi'), ('Официант', 'Ofitsiant'),
      ('IT mutaxassis', 'Dasturchi va IT'), ('Italyan tili', null), ('Медсестра', 'Hamshira'), ('Штукатур', 'Boʻyoqchi va suvoqchi'),
      ('Call-центр оператор', 'Call-markaz va dispetcher'), ('Менеджер', 'Menejer'), ('Astronavt', null)) v(title, want) loop
    assert (select trade from public._trades_of(array[x.title])) is not distinct from x.want,
      format('%s → %s', x.title, (select trade from public._trades_of(array[x.title])));
  end loop;

  perform tests.login(boss);
  perform tests.fails(format('select public.admin_market(%L,%L)', d, d), 'admin only');
  perform tests.anon();
  perform tests.fails(format('select public.admin_market(%L,%L)', d, d), 'permission denied');

  perform tests.superuser();
  update public.jobs set status = 'closed' where status = 'open';
  foreach j in array array[tests.job(co, 'Oshpaz'), tests.job(co, 'Повар'), tests.job(co, 'Astronavt')] loop
    perform tests.superuser();
    update public.jobs set region = 'Farg''ona', salary_min = 4000000, salary_max = 6000000, currency = 'UZS', salary_period = 'month' where id = j;
  end loop;
  update public.jobs set salary_min = 200000, salary_max = null, salary_period = 'day' where title = 'Повар' and company_id = co;
  update public.profiles set role = 'job_seeker', desired_positions = array['Oshpaz', 'Повар', 'Haydovchi'], desired_region = 'Fargʻona' where id = s1;
  perform tests.login(admin_uid, admin => true);
  r := public.admin_market(d, d);
  assert (r->>'open')::int = 3 and (r->>'unsorted')::int = 1
     and (select sum((e->>'open')::int) from jsonb_array_elements(r->'rows') e) = 3, format('adds up %s', r);
  assert r->'rows' @> '[{"trade":"Oshpaz","open":2,"companies":1,"pay":5000000,"paid":1,"seekers":1}]', format('cook %s', r->'rows');
  assert r->'untitled' @> '[{"label":"Astronavt","n":1}]', 'the unknown title is shown';
  r := public.admin_market(d, d, 'Farg''ona', 'Oshpaz');
  assert (r->>'open')::int = 2 and (r->>'seekers')::int = 1 and r->'companies' @> '[{"label":"Bozor Co","n":2}]'
     and r->'regions' @> '[{"region":"Farg''ona","open":2,"seekers":1}]', format('one trade %s', r);
end $$;
