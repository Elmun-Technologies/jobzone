-- Tiers precede page boundaries, preserve visibility and keep other regions.
do $$
declare
  company uuid := tests.employer('near-boss@test.uz', 'Gʻalaba');
  pin uuid := tests.job(company, 'Oʻqituvchi');
  district_job uuid := tests.job(company, 'Ўқитувчи');
  nearby uuid := tests.job(company, 'Oʻqituvchi');
  city_job uuid := tests.job(company, 'Oʻqituvchi');
  oblast uuid := tests.job(company, 'Oʻqituvchi');
  another uuid := tests.job(company, 'Oʻqituvchi');
  tie uuid := tests.job(company, 'Oʻqituvchi');
  draft uuid := tests.job(company, 'Oʻqituvchi', 'draft');
  expired uuid := tests.job(company, 'Oʻqituvchi');
  blocked uuid := tests.job(company, 'Oʻqituvchi');
  ids uuid[];
  names jsonb;
begin
  perform tests.superuser();
  update public.jobs set posted_at = now() - interval '1 day' where company_id = company;
  update public.jobs set city = 'Qibray', lat = 41.32, lng = 69.28,
    contact_phone = '+998901112233', show_phone_on_listing = false where id = pin;
  update public.jobs set city = 'Чиланзарский район' where id = district_job;
  update public.jobs set city = 'Tashkent Region', lat = 41.40, lng = 69.28 where id = nearby;
  update public.jobs set city = 'г. Ташкент' where id = city_job;
  update public.jobs set region = 'Ташкентская область', city = 'Tashkent' where id = oblast;
  update public.jobs set city = 'Бухара', lat = 0, lng = 0 where id in (another, tie);
  perform set_config('app.applying_promotion', '1', true);
  update public.jobs set boosted_until = now() + interval '1 day' where id in (city_job, oblast);
  perform set_config('app.applying_promotion', '0', true);
  update public.jobs set expires_at = now() - interval '1 hour' where id = expired;
  perform set_config('app.moderating', '1', true);
  update public.jobs set blocked_at = now() where id = blocked;
  perform set_config('app.moderating', '0', true);

  perform tests.anon();
  perform tests.fails('select * from public.uz_places', 'permission denied');
  perform tests.fails('select * from public.local_recommended_jobs(null)', 'permission denied');
  perform tests.fails('select * from public.local_candidates(null)', 'permission denied');
  assert not (select prosecdef from pg_proc where oid =
              'public.local_job_feed(text,text,float8,float8)'::regprocedure);
  ids := array(select id from public.local_job_feed('Toshkent shahri','Chilonzor',41.31,69.28)
                where status = 'open' and search_text like '%oqituvchi%' and search_text like '%galaba%');
  assert ids = array[pin, district_job, nearby, city_job, oblast, least(another,tie), greatest(another,tie)],
    format('unexpected distance/district/region/boost order %s', ids);
  assert array(select id from public.local_job_feed('Tashkent','Чилонзор',41.31,69.28)
                where search_text like '%oqituvchi%' and id <> district_job limit 2 offset 1) = array[nearby, city_job],
    'filters need to precede the page cut';
  assert (select contact_phone is null from public.local_job_feed(null) where id = pin);
  assert (select id from public.local_job_feed('Тошкент вилояти') limit 1) = oblast;
  assert (select id from public.local_job_feed('Tashkent city',null,0,0) limit 1) = city_job;
  assert (select id from public.local_job_feed('Tashkent',null,'NaN','Infinity') limit 1) = city_job;
  assert (select count(*) from public.local_job_feed(null)) = 7;
  names := public._local_places();
  assert public._local_level(public._local_area(names,'Fargʻona', 'Qo’qon',null),
                             public._local_area(names,null,null,'Коканд')) = 2;
  assert public._local_level(public._local_area(names,'Xorazm',null,null),
                             public._local_area(names,null,null,'Ургенч')) = 1;
  assert public._local_level(public._local_area(names,'Qashqadaryo',null,null),
                             public._local_area(names,null,null,'Кашкадарьинская область')) = 1;
  assert public._local_level(public._local_area(names,'Toshkent viloyati','Toshkent',null),
                             public._local_area(names,null,null,'Тошкент тумани')) = 2;
  assert public._local_level(public._local_area(names,'Toshkent viloyati',null,null),
                             public._local_area(names,null,null,'Zangiota, Oʻzbekiston')) = 1;
  assert public._local_level(public._local_area(names,'Fargona','Toshloq',null),
                             public._local_area(names,'Toshkent viloyati','Toshloq',null)) = 0;
end $$;

-- A lower-scoring local résumé match beyond the original top 30 must surface.
-- The separately requested area must not make irrelevant jobs eligible.
do $$
declare
  company uuid := tests.employer('local-rec-boss@test.uz');
  seeker uuid := tests.user('local-rec@test.uz');
  local_job uuid := tests.job(company, 'Dizayner');
  ignored uuid := tests.job(company, 'Dizayner');
  applied uuid := tests.job(company, 'Dizayner');
  irrelevant uuid := tests.job(company, 'Haydovchi');
  ids uuid[];
begin
  update public.profiles set city='Buxoro', headline='Dizayner' where id=seeker;
  update public.jobs set city='Чиланзар' where company_id = company;
  for i in 1..31 loop
    perform tests.job(company,'Dizayner '||i);
  end loop;
  update public.jobs set city='Buxoro' where company_id=company and title like 'Dizayner %';
  insert into public.applications(job_id,applicant_id) values (applied,seeker);
  perform tests.login(seeker);
  insert into public.dismissed_jobs(profile_id,job_id) values (seeker,ignored);
  assert not exists(select from public.recommended_jobs() where id = local_job);
  ids := array(select id from public.local_recommended_jobs('Toshkent shahri','Chilonzor'));
  assert cardinality(ids) = 30 and ids[1] = local_job;
  assert not (ids && array[ignored,applied,irrelevant]);
  assert not exists(select from public.recommended_jobs() where id = local_job),
    'local preferences leaked into the original résumé broadcast pool';
end $$;

-- Employer results require an active, owned, open vacancy. No contact fields,
-- profile pins, non-consenting users, prior applicants or repeat invitations.
do $$
declare
  company uuid := tests.employer('local-hiring@test.uz');
  boss uuid := tests.owner_of(company);
  j uuid := tests.job(company, 'Omborchi');
  close_free uuid := tests.user('local-free@test.uz');
  close_pro uuid := tests.user('local-pro@test.uz');
  same_region uuid := tests.user('local-region@test.uz');
  far_skilled uuid := tests.user('local-skilled@test.uz');
  opted_out uuid := tests.user('local-private@test.uz');
  suspended uuid := tests.user('local-suspended@test.uz');
  applied uuid := tests.user('local-applied@test.uz');
  notified uuid := tests.user('local-notified@test.uz');
  invited uuid := tests.user('local-invited@test.uz');
  ids uuid[];
  row_data jsonb;
begin
  update public.jobs set region='Toshkent shahri', district='Chilonzor', city='Tashkent',
    skills_required=array['Excel'] where id=j;
  update public.profiles set role='job_seeker', is_open_to_work=true,
    headline='Omborchi', city='Чиланзар', lat=41.321, lng=69.381, phone='+998901112233'
    where id in (boss,close_free,close_pro,same_region,far_skilled,opted_out,suspended,applied,notified,invited);
  update public.profiles set desired_region='Ташкент', desired_district='Чилонзор', city='Samarqand',
    full_name=case when id=close_pro then 'Ziyoda' else 'Ali' end where id in (close_free,close_pro);
  update public.profiles set city='Юнусабад' where id=same_region;
  update public.profiles set city='Самарканд' where id=far_skilled;
  update public.profiles set is_open_to_work=false where id=opted_out;
  perform set_config('app.moderating', '1', true);
  update public.profiles set suspended_at=now() where id=suspended;
  perform set_config('app.moderating', '0', true);
  insert into public.applications(job_id,applicant_id) values (j,applied);
  insert into public.candidate_invite_log(employer_id,job_id,candidate_id) values (boss,j,invited);
  insert into public.notifications(recipient_id,type,title,data) values
    (notified,'job_match','Invited',jsonb_build_object('job_id',j,'invited',true));
  update public.platform_settings set value=value||'{"enabled":true}'::jsonb where key='subscriptions';
  perform public._grant_subscription(close_pro,'seeker_pro','admin',null,30);
  perform tests.login(far_skilled);
  insert into public.profile_skills(profile_id,skill_id)
  select far_skilled,id from public.ensure_skills(array['Excel']);
  assert not exists(select from public.local_candidates(j)), 'non-owner can browse candidates';
  perform tests.login(boss);
  ids := array(select id from public.local_candidates(j,'Samarqand','Samarqand'));
  assert ids = array[close_pro,close_free,same_region,far_skilled],
    format('priority, visibility or vacancy location mismatch %s',ids);
  select to_jsonb(c) into row_data from public.local_candidates(j) c where c.id=close_pro;
  assert row_data->>'location_level'='2' and row_data->>'desired_district'='Чилонзор';
  assert not (row_data ?| array['lat','lng','phone','email','address_text']);
  assert (select location_level=1 and score=5 from public.local_candidates(j) where id=same_region);
  assert (select location_level=0 and score=4 and skills_matched=1 and role_match
            from public.local_candidates(j) where id=far_skilled);
  perform tests.superuser();
  update public.jobs set region=null,district=null,city='  ' where id=j;
  perform tests.login(boss);
  assert (select id from public.local_candidates(j,'Samarqand','Samarqand') limit 1)=far_skilled;
  perform tests.superuser();
  update public.jobs set expires_at=now()-interval '1 day' where id=j;
  perform tests.login(boss);
  assert not exists(select from public.local_candidates(j));
  perform tests.superuser();
  update public.jobs set expires_at=null,status='closed' where id=j;
  perform tests.login(boss);
  assert not exists(select from public.local_candidates(j));
  perform tests.superuser();
  update public.jobs set status='open' where id=j;
  perform set_config('app.moderating','1',true);
  update public.companies set blocked_at=now() where id=company;
  perform set_config('app.moderating','0',true);
  perform tests.login(boss);
  assert not exists(select from public.local_candidates(j));
end $$;

-- Local employer directory. One row per company, best public vacancy wins.
do $$
declare
  closest uuid := tests.employer('dir-pin@test.uz', 'Local Zebra');
  verified uuid := tests.employer('dir-ver@test.uz', 'Local Delta');
  district_id uuid := tests.employer('dir-near@test.uz', 'Local Bravo');
  city_job uuid := tests.employer('dir-city@test.uz', 'Local Charlie');
  other uuid := tests.employer('dir-far@test.uz', 'Local Alpha');
  none uuid := tests.employer('dir-none@test.uz', 'Local Alpha');
  hidden uuid := tests.employer('dir-hidden@test.uz', 'Local Hidden');
  nearest_job uuid := tests.job(closest);
  expired uuid := tests.job(other);
  blocked uuid := tests.job(other);
  owner_uid uuid := tests.owner_of(hidden);
  ids uuid[];
  card jsonb;
begin
  perform tests.job(closest);
  perform tests.job(verified);
  perform tests.job(district_id);
  perform tests.job(city_job);
  perform tests.job(other, 'Omborchi', 'draft');
  perform tests.job(hidden);
  update public.jobs set city='Чиланзар' where company_id in (verified,district_id,other,hidden);
  update public.jobs set city='Buxoro' where company_id=closest;
  update public.jobs set lat=41.32,lng=69.28 where id=nearest_job;
  update public.jobs set expires_at=now()-interval '1 hour' where id=expired;
  perform set_config('app.granting_verification','1',true);
  update public.companies set is_verified=true where id=verified;
  perform set_config('app.granting_verification','0',true);
  perform set_config('app.moderating','1',true);
  update public.companies set blocked_at=now() where id=hidden;
  update public.jobs set blocked_at=now() where id=blocked;
  perform set_config('app.moderating','0',true);

  perform tests.anon();
  assert not (select prosecdef from pg_proc where oid =
              'public.local_companies(text,text,float8,float8)'::regprocedure);
  ids := array(select id from public.local_companies('Toshkent shahri','Chilonzor',41.31,69.28)
                where name ilike 'local %' limit 48);
  assert ids = array[closest,verified,district_id,city_job,least(other,none),greatest(other,none)],
    format('company tiers, exclusions or tie breaks failed %s',ids);
  select to_jsonb(c) into card from public.local_companies('Ташкент','Чилонзор') c
    where name ilike '%local d%' limit 1;
  assert card->>'id'=verified::text and card->>'is_verified'='true';
  assert not (card ?| array['owner_id','verified_by','lat','lng','import_key','blocked_reason']);
  -- RLS lets owners inspect their own blocked row. This RPC never lists it.
  perform tests.login(owner_uid);
  assert not exists(select from public.local_companies('Tashkent') where id=hidden);
end $$;
