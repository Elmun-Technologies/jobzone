do $$
declare co uuid:=tests.employer('mute-boss@unit.test'); boss uuid:=tests.owner_of(co);
 u uuid:=tests.user('mute-applicant@unit.test'); a uuid:=tests.job(co,'Водитель');
 b uuid:=tests.job(co,'Haydovchi'); x uuid:=tests.job(co,'Driver');
begin
 update public.profiles set is_open_to_work=true,headline='driver' where id=u;
 update public.jobs set posted_at=now()-interval '2 hours' where company_id=co;
 insert into public.dismissed_jobs(profile_id,job_id)values(u,a);
 insert into public.applications(applicant_id,job_id)values(u,b);
 insert into public.saved_searches(profile_id,name,keywords,last_alerted_at)
 values(u,'Driving','driver',now()-interval '2 days');
 perform tests.login(boss);
 assert not exists(select from public.local_candidates(a) where id=u);
 perform tests.fails(format('select public.invite_candidate(%L,%L)',a,u),'candidate_not_available');
 perform tests.superuser();
 assert not exists(select from public.candidate_invite_log where job_id=a);
 assert public.run_saved_search_alerts()=1;
 assert exists(select from public.notifications where recipient_id=u and data->>'job_id'=x::text);
 insert into public.saved_searches(profile_id,name,keywords,last_alerted_at)
 values(u,'Haydovchi','haydovchi',now()-interval '2 days');
 assert public.run_saved_search_alerts()=0;
end $$;
