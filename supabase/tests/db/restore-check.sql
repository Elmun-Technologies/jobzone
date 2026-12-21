analyze public.jobs;
do $$
declare u uuid:=(select id from auth.users where email='reader@example.test');
 n int; started timestamptz;
begin
 assert (select count(*) from public.jobs where title like 'Водитель %')>=1000;
 perform tests.login(u);
 assert (select count(*) from public.course_completions where course='spreadsheet')=1;
 started:=clock_timestamp();
 select count(*) into n from public.local_recommended_jobs('Toshkent shahri',null,null,null);
 assert n=30,format('expected 30 recommendations, got %s',n);
 raise notice '10k jobs, 30 recommendations in % ms',round(extract(epoch from clock_timestamp()-started)*1000);
 perform tests.anon();
 perform tests.fails('select * from public.course_completions','permission denied');
 started:=clock_timestamp();
 select count(*) into n from public.job_search_feed where search_text like '%driver%' and company_id=(select company_id from public.job_feed where title='Водитель 10000' limit 1);
 assert n=1000,format('expected 1000 matches, got %s',n);
 raise notice '10k jobs, 1000 matches in % ms',round(extract(epoch from clock_timestamp()-started)*1000);
end $$;
