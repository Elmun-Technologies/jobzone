-- The district, not the city's centre, places a vacancy on the map (0170).
do $$
declare
  admin_uid uuid := tests.user('admin-district@test.uz');
  src uuid; p uuid; j uuid; own uuid; la float8; lo float8;
begin
  assert (select lat from public.uz_place_lookup('Toshkent', 'Chilonzor tumani')) = 41.275, 'the district first';
  assert (select lat from public.uz_place_lookup('Ташкент', 'Чиланзарский район')) = 41.275, 'in Russian';
  assert (select lat from public.uz_place_lookup('Toshkent shahri', 'Yashnabod')) =
         (select lat from public.uz_places where key = 'yashnobod'), 'another spelling';
  assert (select lat from public.uz_place_lookup('Chilonzor', 'Toshkent')) = 41.275, 'the two swapped';
  assert (select lat from public.uz_place_lookup('Toshkent', 'Sebzor yaqini')) = 41.3111, 'an unknown district: the town';
  assert (select lat from public.uz_place_lookup('Toshkent', null)) = 41.3111, 'no district: the town';
  assert (select region from public.uz_place_lookup('Toshkent', 'Gʻijduvon')) = 'Toshkent shahri', 'a district of another region';
  assert (private.discovery_point(null, null, 'Sergeli tumani', 'Toshkent', 'Toshkent shahri'))[1] = 41.227, 'the map''s own guess';

  perform tests.login(admin_uid, admin => true);
  src := public.admin_upsert_import_source(null, 'telegram', 'tuman_kanal', 'Tuman kanal');
  perform tests.superuser();
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
    values (src, '1', md5('d1'), 'Sotuvchi, Sergeli') returning id into p;
  j := public.import_vacancy(p, jsonb_build_object('title', 'Sotuvchi', 'company_name', 'Tuman Co', 'city', 'Toshkent',
    'district', 'Sergeli tumani', 'region', 'Toshkent shahri', 'salary_min', 4000000, 'contact_phone', '+998901112233'));
  select lat, lng into la, lo from public.jobs where id = j;
  assert abs(la - 41.227) < 0.016 and abs(lo - 69.219) < 0.016, format('imported at %s, %s', la, lo);

  -- One listed before 0170 stands at the centre and is moved; a point that
  -- somebody set by hand is not.
  perform set_config('app.importing', '1', true);
  update public.jobs set lat = 41.3111 + public.import_jitter(import_fingerprint, 1),
                         lng = 69.2797 + public.import_jitter(import_fingerprint, 2) where id = j;
  assert private.move_to_district() = 1, 'the old pin was not moved';
  assert (select lat = la and lng = lo from public.jobs where id = j), 'moved to another place';
  assert (select map_lat = la from private.job_discovery where job_id = j), 'the map still shows the centre';
  update public.jobs set lat = 41.3, lng = 69.28 where id = j;
  assert private.move_to_district() = 0, 'a point set by hand was moved';
end;
$$;
