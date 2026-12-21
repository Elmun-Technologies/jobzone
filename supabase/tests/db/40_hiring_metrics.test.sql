do $$
declare co uuid:=tests.employer('ranking@test.uz'); boss uuid:=tests.owner_of(co);
 seeker uuid:=tests.user('worker@test.uz'); reviewer uuid:=tests.user('reviewer@test.uz');
 a uuid:=tests.job(co,'Водитель'); b uuid:=tests.job(co,'Haydovchi');
 c uuid; new_id uuid; src uuid; p uuid; i int; app uuid; rep jsonb;
begin
 assert public.title_matches_positions('Водитель','driver',null);
 assert public.title_matches_positions('Haydovchi',null,array['водитель']);
 assert not public.title_matches_positions('Operator','%%% ',null);
 assert not public.title_matches_positions('Driver','Forklift driver',null);
 assert public.job_document('Haydovchi','test',null) like '%drvier%';
 update public.profiles set is_open_to_work=true,headline='Driver',desired_pay_min=6000000,desired_pay_currency='UZS' where id=seeker;
 update public.jobs set region='Toshkent shahri',salary_min=case when id=a then 6500000 else 4000000 end,
 salary_period='month',salary_display='exact',posted_at=now()-case when id=a then interval '2 hours' else interval '1 hour' end where company_id=co;
 insert into public.saved_searches(profile_id,name,keywords,last_alerted_at) values
 (seeker,'Driver','driver',now()-interval '1 day'),(seeker,'Haydovchi','haydovchi',now()-interval '1 day');
 assert public.run_saved_search_alerts()=2,'duplicate alerts for overlapping searches';
 perform tests.login(boss);
 assert exists(select from public.local_candidates(a) where id=seeker and role_match);
 perform tests.login(seeker);
 assert (select id from public.local_recommended_jobs('Toshkent shahri',null,null,null) limit 1)=a;
 perform tests.fails('select public.hiring_metrics()','admin only');
 perform tests.fails('select * from public.review_inventory()','admin only');
 perform tests.superuser();
 for i in 1..5 loop
  c:=tests.user('applicant-'||i||'@test.uz');
  insert into public.applications(job_id,applicant_id)values(a,c) returning id into app;
  update public.applications set applied_at=now()-interval '4 days' where id=app;
  if i<5 then
   insert into public.application_status_history(application_id,status,changed_by,changed_at) values(app,'interview',boss,now()-interval '3 days');
  end if;
 end loop;
 update public.jobs set salary_min=100000,salary_max=200000 where id=b;
 perform tests.anon();
 rep:=public.job_insights(a);
 assert (rep->>'prompt_rate')::int=80,rep::text;
 assert (rep->>'quality')::int between 0 and 100;
 assert rep->>'paid_rate' is null;
 perform tests.fails('select public.hiring_metrics()','permission denied');
 perform tests.login(reviewer,true);
 assert exists(select from public.review_inventory() where job_id=b and 'check_unit'=any(signals));
 assert (public.hiring_metrics()->>'interviews')::int>=4;
 src:=public.admin_upsert_import_source(null,'telegram','unit_checks','Sample');
 perform tests.superuser();
 for i in 1..4 loop
  insert into public.imported_posts(source_id,external_id,text_hash,raw_text)values(src,i::text,md5('units'||i),'test')returning id into p;
  new_id:=public.import_vacancy(p,jsonb_build_object('title','Analitik','city','Toshkent','contact_phone','+998901234567','salary_min',180000,'salary_period',case i when 1 then 'day' when 2 then 'month' when 3 then 'bad' else 'day' end));
  if i=1 then a:=new_id; assert a is not null;
  elsif i=2 then assert new_id is not null and new_id<>a;
  elsif i=3 then assert new_id is null and (select reason='invalid_pay_unit' from public.imported_posts where id=p);
  else assert new_id=a; end if;
 end loop;
end $$;
