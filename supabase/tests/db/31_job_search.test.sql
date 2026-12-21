-- 0130: keyword search in the guest feed and in the saved-search dispatcher.
do $$
declare
  company uuid := tests.employer('search-boss@example.test', 'Gʻalaba Maktabi');
  boss uuid := tests.owner_of(company);
  seeker uuid := tests.user('search-user@example.test');
  job uuid := tests.job(company, 'БОШЛАНҒИЧ СИНФ ЎҚИТУВЧИСИ');
  draft uuid := tests.job(company, 'Boshlangich sinf oqituvchisi', 'draft');
  expired uuid := tests.job(company, 'Boshlangich sinf oqituvchisi');
  dismissed uuid := tests.job(company, 'Boshlangich sinf oqituvchisi');
  unrelated uuid := tests.job(company, 'Boshlangich sinf tarbiyachisi');
  hidden uuid := tests.job(tests.employer('search-hidden@example.test', 'Gʻalaba 2'), 'Oʻqituvchi');
  subject uuid;
  words text[] := public.job_search_patterns('TALIM G’ALABA oqituvchi');
begin
  assert public.fold_job_search('Бошланғич ЎҚИТУВЧИ ҲАЙДОВЧИ Ёрдамчи етказиш') =
    public.fold_job_search('Boshlang‘ich o''qituvchi haydovchi yordamchi yetkazish');
  assert public.fold_job_search('Taʼlim Gʹisht O′rinbosar G`olib') = 'talim gisht orinbosar golib';
  assert words = array['%talim%','%galaba%','%oqituvchi%'];
  assert public.job_search_patterns(''' ,()*:%_#') is null;
  assert cardinality(public.job_search_patterns('1 1 2 3 4 5 6 7 8 9')) = 8;
  assert public.job_search_patterns(repeat('A',120)||' B') = array['%'||repeat('a',120)||'%'];
  assert '100% бонус' like all(public.job_search_patterns('100%'));
  assert not ('1000' like all(public.job_search_patterns('100%')));
  assert not ('abc' like all(public.job_search_patterns('a_c')));
  assert 'c++' like all(public.job_search_patterns('C++'));
  assert not has_function_privilege('anon','public.run_saved_search_alerts()', 'EXECUTE');
  assert not has_function_privilege('authenticated','public.run_saved_search_alerts()', 'EXECUTE');
  assert has_function_privilege('service_role','public.run_saved_search_alerts()', 'EXECUTE');

  perform tests.superuser();
  insert into public.job_categories(name,slug) values ('Ta’lim', 'search-school') returning id into subject;
  update public.jobs set category_id = subject where id in (job,draft,expired,dismissed,unrelated,hidden);
  update public.jobs set expires_at = now() - interval '1 hour' where id = expired;
  perform set_config('app.moderating', '1', true);
  update public.companies set blocked_at = now() where id = (select company_id from public.jobs where id = hidden);
  perform set_config('app.moderating', '0', true);
  perform tests.login(boss);
  update public.jobs set contact_phone = '+998901112233', show_phone_on_listing = false where id = job;
  assert not exists (select from public.job_search_feed where id=draft);
  perform tests.anon();
  assert not has_table_privilege('anon','public.job_search_feed','UPDATE');
  assert not exists (select from public.job_search_feed where id in (draft,expired,hidden));
  assert (select contact_phone is null and search_text not like '%998901112233%'
            from public.job_search_feed where id=job);
  -- The PostgREST builders send one LIKE per word and retain the facet.
  assert (select count(*) from public.job_search_feed
    where search_text like '%oqituvchi%' and search_text like '%talim%'
      and search_text like '%galaba%' and city='Toshkent') = 2;
  perform tests.login(seeker);
  insert into public.dismissed_jobs(profile_id,job_id) values(seeker,dismissed);
  assert (select array_agg(id) from public.job_search_feed
    where search_text like all(words) and id not in (select job_id from public.dismissed_jobs)) = array[job];

  perform tests.superuser();
  insert into public.saved_searches(profile_id, name, keywords, city, last_alerted_at) values
    (seeker, 'Lesson', 'talim G’ALABA oqituvchi', 'Toshkent', now() - interval '1 hour'),
    (seeker, 'Other city', 'ўқитувчи', 'Buxoro', now() - interval '1 hour'),
    (boss, 'My own posts', 'оқитувчи', null, now() - interval '1 hour');
  assert public.run_saved_search_alerts() = 1;
  assert exists (select from public.notifications where recipient_id=seeker and type='job_match'
                   and data->>'job_id'=job::text and data->>'search_name'='Lesson');
  assert public.run_saved_search_alerts() = 0, 'same match alerted again';

  update public.companies set name = 'Yangi maktab' where id = company;
  perform tests.anon();
  assert (select search_text like '%yangi%' and search_text not like '%galaba%'
            from public.job_search_feed where id=job), 'employer rename not reflected';
end $$;
