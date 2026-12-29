-- A vacancy posted without a region gets one from its place (0168).
do $$
declare
  co uuid := tests.employer('jr-emp@test.uz', 'Oy Co');
  j uuid; r text; d text;
begin
  assert private.region_of_place('Toshkent', null, null, null) = 'Toshkent shahri', 'the capital';
  assert private.region_of_place('Ташкент', null, null, null) = 'Toshkent shahri', 'in Russian';
  assert private.region_of_place('Toshkent viloyati', null, null, null) = 'Toshkent viloyati', 'a region, not the town in its name';
  assert private.region_of_place('Fargʻona', null, null, null) = 'Farg''ona', 'the other apostrophe';
  assert private.region_of_place(null, 'Chilonzor', null, null) = 'Toshkent shahri', 'by the district';
  assert private.region_of_place('Самаркандская область', null, 39.65, 66.96) = 'Samarqand', 'by the point';
  assert private.region_of_place('Moskva', null, 55.75, 37.61) is null, 'far from any town';
  assert private.region_of_place(null, null, null, null) is null, 'nothing to go by';

  -- The website: a city and no region, written by the owner.
  delete from public.telegram_channels;
  insert into public.telegram_channels (chat_id, title, region, is_active) values
    ('-1', 'Toshkent', 'Toshkent shahri', true), ('-2', 'Buxoro', 'Buxoro', true);
  perform tests.login(tests.owner_of(co));
  insert into public.jobs (company_id, posted_by, title, city, status, salary_min)
  values (co, tests.owner_of(co), 'Marketolog', 'Toshkent', 'open', 5000000);
  perform tests.superuser();
  select id, region into j, r from public.jobs where company_id = co and title = 'Marketolog';
  assert r = 'Toshkent shahri', format('web post: %s', r);
  assert exists (select 1 from public._channel_queue('-1') where job_id = j), 'not owed to its region''s channel';
  assert not exists (select 1 from public._channel_queue('-2') where job_id = j), 'owed to another region';

  -- The website moves it: only the city changes.
  update public.jobs set district = 'Chilonzor tumani' where id = j;
  perform tests.login(tests.owner_of(co));
  update public.jobs set city = 'Buxoro' where id = j;
  perform tests.superuser();
  select region, district into r, d from public.jobs where id = j;
  assert r = 'Buxoro' and d is null, format('moved: %s, %s', r, d);
  -- The app sends the region itself, and is believed.
  update public.jobs set city = 'Toshkent', region = 'Toshkent viloyati' where id = j;
  assert (select region from public.jobs where id = j) = 'Toshkent viloyati', 'the app''s region was overruled';
  -- An edit of something else, or a client that clears it, loses nothing.
  update public.jobs set title = 'SMM' where id = j;
  assert (select region from public.jobs where id = j) = 'Toshkent viloyati', 'a title edit moved it';
  update public.jobs set region = null where id = j;
  assert (select region from public.jobs where id = j) = 'Toshkent shahri', 'cleared';
end
$$;
