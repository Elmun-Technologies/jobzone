-- This opt-in read benchmark runs only in run.sh's fresh temporary cluster.
-- Include real listing triggers, role policies, joins and current lookup tables.
do $$
declare co uuid:=tests.employer('scale@example.test'); boss uuid:=tests.owner_of(co); part int;
begin
 for part in 0..9 loop
 insert into public.jobs(company_id,posted_by,title,status,city,lat,lng,salary_period)
 select co,boss,case when i%100=0 then 'Водитель' else 'Operator' end||' '||i,'open',
   case when i%3=0 then 'Buxoro' else 'Toshkent' end,
   (case when i%3=0 then 39.77 else 41.31 end)+(i%101)/10000.0,
   case when i%3=0 then 64.43 else 69.28 end,'month'
 from generate_series(1+part*10000,(part+1)*10000) i;
 end loop;
end $$;
analyze public.jobs;
analyze private.job_discovery;
do $$
declare co uuid:=(select company_id from public.job_feed where title='Водитель 100000' limit 1);
 n int; t timestamptz;
begin
 perform tests.anon();
 t:=clock_timestamp();
 select count(*) into n from public.job_map_feed where company_id=co and search_text like '%driver%';
 assert n=1000,format('expected 1000, got %s',n);
 raise notice '100k feed, 1000 drivers, % ms',round(extract(epoch from clock_timestamp()-t)*1000);
 t:=clock_timestamp();
 select count(*) into n from public.job_map_feed where company_id=co and search_text like '%haydovchi%'
   and map_lat between 39 and 40 and map_lng between 64 and 65;
 assert n=333,format('expected 333, got %s',n);
 raise notice '100k feed with bounds, 333 drivers, % ms',round(extract(epoch from clock_timestamp()-t)*1000);
end $$;
reset role;
-- The million-row microbenchmark isolates only the spatial/text index.
-- No HTTP, RLS or feed joins in this part, no persistent rows or real data.
create temp table scale_keys (like private.job_discovery including indexes);
insert into scale_keys
select gen_random_uuid(),d.search_text,d.title_key,d.title_aliases,d.map_lat,d.map_lng
from (select k.* from private.job_discovery k join public.jobs j on j.id=k.job_id where j.company_id=(select company_id from public.jobs where title='Водитель 100000' limit 1)) d
cross join generate_series(1,10);
analyze scale_keys;
do $$
declare n int; t timestamptz;
begin
 assert (select count(*) from scale_keys)=1000000;
 t:=clock_timestamp();
 select count(*) into n from scale_keys where search_text like '%driver%' and map_lat between 39 and 40 and map_lng between 64 and 65;
 assert n>0;
 raise notice '1M projection only, % matches in % ms',n,round(extract(epoch from clock_timestamp()-t)*1000);
end $$;
