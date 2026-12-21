do $$
declare co uuid:=tests.employer('map-board@example.test','Transport');
 a uuid:=tests.job(co,'Водитель'); b uuid:=tests.job(co,'Kuryer'); x uuid:=tests.job(co,'Unknown');
begin
 update public.jobs set lat=null,lng=null,city='Buxoro',district=null,region='Buxoro' where id=a;
 update public.jobs set lat=41.31,lng=69.25,salary_period='day' where id=b;
 update public.jobs set lat=0,lng=0,city='Atlantis',district=null,region=null where id=x;
 perform tests.anon();
 perform tests.fails('select * from private.job_discovery','permission denied');
 assert exists(select from public.job_search_feed where id=x);
 assert not exists(select from public.job_map_feed where id=x);
 assert exists(select from public.job_map_feed where id=a and lat is null and map_lat between 39 and 40 and map_lng between 64 and 65
    and search_text like all(array['%driver%','%haydovchi%','%voditel%','%drvier%']));
 assert not exists(select from public.job_map_feed where id=b and map_lat between 39 and 40);
 perform tests.superuser();
 update public.jobs set title='Повар',city='Atlantis',region=null,lat=41.33,lng=69.2 where id=a;
 assert exists(select from public.job_map_feed where id=a and map_lat=41.33 and search_text like '%oshpaz%' and search_text not like '%driver%');
 update public.jobs set expires_at=now()-interval '1 day' where id=a;
 update public.jobs set status='closed' where id=b;
 perform tests.anon();
 assert not exists(select from public.open_discovery_keys where job_id in (a,b));
 perform tests.superuser();
 perform set_config('app.moderating', '1', true);
 update public.companies set blocked_at=now() where id=co;
 perform tests.anon();
 assert not exists(select from public.open_discovery_keys where job_id=x);
end $$;
