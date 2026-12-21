do $$
declare co uuid:=tests.employer('work@unit.test'); seeker uuid:=tests.user('search@unit.test');
a uuid:=tests.job(co,'Водитель'); b uuid:=tests.job(co,'Haydovchi'); sid uuid;
begin
 update public.jobs set salary_min=4500000,salary_max=6000000, night_shift=(id=a),region='Buxoro',posted_at=now()-interval '1 minute' where company_id=co;
 assert (select count(*) from public.job_search_feed where search_text like '%driver%')=2;
 assert public.job_document('Cook','Atlas','food') like '%oshpaz%';
 assert public.job_document('Kassir','Driver','sales') not like '%haydovchi%';
 insert into public.saved_searches(profile_id,name,keywords,filters,last_alerted_at) values(seeker,'Night driver','driver',
 '{"region":"Buxoro","night":"1","salaryMin":"5000000","currency":"UZS","sort":"salary"}',now()-interval '2 days') returning id into sid;
 perform public.run_saved_search_alerts();
 assert (select count(*) from public.notifications where data->>'saved_search_id'=sid::text)=1;
 assert exists(select from public.notifications where data->>'job_id'=a::text and data->>'saved_search_id'=sid::text);
 insert into public.saved_searches(profile_id,name,filters)values(seeker,'Buxoro','{"region":"Buxoro","night":"1"}');
 perform tests.fails(format('insert into public.saved_searches(profile_id,name,filters) values(%L,%L,%L)',seeker,'bad','{"salaryMin":"not numeric"}'),'saved_search_invalid_filter');
end $$;
