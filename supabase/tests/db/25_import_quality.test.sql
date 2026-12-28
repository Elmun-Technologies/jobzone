-- Vacancy import (0126): only Uzbekistan, couriers only from known
-- employers, contact-less reposts merged, and a point from the named town.

do $$
declare
  admin_uid uuid := tests.user('admin-quality@test.uz');
  src  uuid;
  p    uuid;
  j1   uuid;
  j2   uuid;
begin
  perform tests.login(admin_uid, admin => true);
  src := public.admin_upsert_import_source(null, 'telegram', 'sifat_kanal', 'Sifat kanal');
  perform tests.superuser();

  -- Place keys: spelling, case and admin words do not matter.
  assert public.uz_place_key('Mirzo Ulug''bek tumani') = 'mirzoulugbek', 'district key';
  assert public.uz_place_key('г. Ташкент') = 'ташкент', 'russian city key';
  assert public.uz_place_key('Toshkent City') = 'toshkent', 'city word kept';
  assert (select region from public.uz_place_lookup('Sergeli; Yunusobod', null)) = 'Toshkent shahri',
    'first place of a list not found';
  assert (select region from public.uz_place_lookup('Qo''qon shahar', null)) = 'Farg''ona', 'town region';
  assert not exists (select 1 from public.uz_place_lookup('Toshkent viloyati', null)),
    'a region name was taken for a town';
  assert not exists (select 1 from public.uz_place_lookup('Атлантида', null)), 'unknown town found';

  -- Work abroad is not listed.
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (src, '1', md5('q1'), 'Moskvada quruvchi kerak') returning id into p;
  j1 := public.import_vacancy(p, jsonb_build_object('title', 'Quruvchi', 'country', 'abroad', 'city', 'Москва'));
  assert j1 is null, 'abroad vacancy imported';
  assert (select status = 'rejected' and reason = 'abroad' from public.imported_posts where id = p),
    'abroad not explained';

  -- A courier from an unnamed or unknown employer is not listed; Uzum's is.
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (src, '2', md5('q2'), 'Kuryer kerak, kunlik pul') returning id into p;
  assert public.import_vacancy(p, jsonb_build_object('title', 'Kuryer', 'contact_phone', '+998901230001')) is null,
    'unnamed courier imported';
  assert (select reason from public.imported_posts where id = p) = 'courier: unknown employer', 'courier not explained';
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (src, '3', md5('q3'), 'Курьер нужен') returning id into p;
  assert public.import_vacancy(p, jsonb_build_object('title', 'Курьер', 'company_name', 'Tez Yetkaz MCHJ',
    'contact_phone', '+998901230002')) is null, 'unknown courier employer imported';
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (src, '4', md5('q4'), 'Uzum Tezkor kuryer') returning id into p;
  j1 := public.import_vacancy(p, jsonb_build_object('title', 'Velo kuryer', 'company_name', 'Uzum Tezkor',
    'contact_phone', '+998901230003', 'city', 'Chilonzor', 'salary_min', 4000000));
  assert j1 is not null, 'known courier employer refused';

  -- The named town gives the region and a point near its centre.
  assert (select region = 'Toshkent shahri'
             and lat between 41.25 and 41.30 and lng between 69.18 and 69.23
            from public.jobs where id = j1), 'no point from the town';

  -- The model's region wins over the town's; then no point is set.
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (src, '5', md5('q5'), 'Oshpaz kerak') returning id into p;
  j2 := public.import_vacancy(p, jsonb_build_object('title', 'Oshpaz', 'region', 'Samarqand', 'city', 'Toshkent',
    'contact_phone', '+998901230004', 'salary_min', 4000000));
  assert (select region = 'Samarqand' and lat is null from public.jobs where id = j2), 'mismatched point set';

  -- A contact-less repost under another channel's name is the same vacancy.
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (src, '6', md5('q6'), 'Ofitsiant kerak, Buxoro') returning id into p;
  j1 := public.import_vacancy(p, jsonb_build_object('title', 'Ofitsiant', 'city', 'Buxoro',
    'salary_min', 3000000, 'salary_max', 4000000));
  assert (select region from public.jobs where id = j1) = 'Buxoro', 'region not from the town';
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (src, '7', md5('q7'), 'OFITSIANT kerak!! Buxoro shahri') returning id into p;
  j2 := public.import_vacancy(p, jsonb_build_object('title', 'ofitsiant', 'company_name', 'Boshqa kanal',
    'city', 'Buxoro shahri', 'salary_min', 3000000, 'salary_max', 4000000));
  assert j2 = j1, 'contact-less repost imported twice';
  assert (select status from public.imported_posts where id = p) = 'duplicate', 'repost not marked';
  -- Another channel's advert for another pay is another vacancy.
  perform tests.login(admin_uid, admin => true);
  src := public.admin_upsert_import_source(null, 'telegram', 'boshqa_kanal', 'Boshqa kanal');
  perform tests.superuser();
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (src, '8', md5('q8'), 'Ofitsiant kerak 5 mln') returning id into p;
  assert public.import_vacancy(p, jsonb_build_object('title', 'Ofitsiant', 'city', 'Buxoro',
    'salary_min', 5000000)) <> j1, 'different pay merged';

  -- Nobody but the server reads the lists.
  perform tests.login(admin_uid, admin => true);
  perform tests.fails('select count(*) from public.uz_places', 'permission denied');
  perform tests.fails('select count(*) from public.import_courier_employers', 'permission denied');
end;
$$;
