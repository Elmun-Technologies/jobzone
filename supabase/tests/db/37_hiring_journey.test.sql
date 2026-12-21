do $$
declare
 co uuid:=tests.employer('hiring@test.uz'); boss uuid:=tests.owner_of(co);
 seeker uuid:=tests.user('apply@test.uz'); stranger uuid:=tests.user('outsider@test.uz');
 j uuid:=tests.job(co,'Driver'); a uuid; revision1 uuid; slot timestamptz:=now()+interval '2 days';
 market uuid;
begin
 update public.jobs set fixed_pay=5000000,bonus_cap=2000000,salary_min=5000000,salary_max=7000000,
 region='Toshkent',skills_required=array['Excel','SQL'] where id=j;
 for i in 1..5 loop
  market:=tests.job(co,'Driver '||i);
  update public.jobs set region='Toshkent',salary_min=4000000 where id=market;
 end loop;
 insert into public.skills(name) values('Excel') on conflict do nothing;
 insert into public.profile_skills(profile_id,skill_id) select seeker,id from public.skills where name='Excel';
 perform tests.login(seeker);
 assert public.job_insights(j)->>'median'='4000000';
 assert public.job_insights(j)->'missing'='["SQL"]';
 assert public.job_insights(j)->'matched'='["Excel"]';
 insert into public.applications(job_id,applicant_id) values(j,seeker) returning id into a;
 perform tests.superuser();
 update public.applications set applied_at=now()-interval '49 hours' where id=a;
 perform tests.login(stranger);
 assert not exists(select from public.hiring_inbox(true));
 perform tests.fails(format('select public.interview_reply(%L,%L,null,array[%L::timestamptz])',a,'offer',slot),'not_available');
 perform tests.login(boss);
 assert (select overdue from public.hiring_inbox(true) where application_id=a);
 perform public.interview_reply(a,'offer',null,array[slot,slot+interval '1 hour']);
 assert not (select overdue from public.hiring_inbox(true) where application_id=a);
 perform tests.login(seeker);
 select revision into revision1 from public.hiring_inbox(false) where application_id=a;
 assert revision1 is not null;
 perform tests.fails(format('select public.interview_reply(%L,%L,%L,null,%L)',a,'accept',revision1,slot+interval '2 hours'),'invalid_slot');
 perform public.interview_reply(a,'accept',revision1,null,slot);
 perform tests.fails(format('select public.interview_reply(%L,%L,%L)',a,'decline',revision1),'stale_offer');
 perform tests.login(boss);
 assert (select chosen=slot and state='accepted' from public.hiring_inbox(true) where application_id=a);
 perform public.interview_reply(a,'cancel',(select revision from public.hiring_inbox(true) where application_id=a));
 perform tests.anon();
 assert public.job_insights(j)->'matched'='null'::jsonb;
 assert public.job_insights(j)->>'reply_hours' is null;
 perform tests.fails('select * from public.hiring_inbox(false)','permission denied');
end $$;
