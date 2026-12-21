do $$
declare co uuid:=tests.employer('affinity@unit.test');
 u uuid:=tests.user('rank@unit.test'); other uuid:=tests.user('independent@unit.test');
 c uuid:=(select id from public.job_categories limit 1);
 d uuid:=(select id from public.job_categories where id<>c limit 1);
 a uuid:=tests.job(co,'Водитель'); b uuid:=tests.job(co,'Haydovchi'); x uuid:=tests.job(co,'Other');
begin
 assert d is not null;
 update public.profiles set headline='driver' where id in(u,other);
 update public.jobs set category_id=case when id=b then d else c end,
 posted_at=now()-case when id=a then interval '1 hour' else interval '5 minutes' end where company_id=co;
 insert into public.bookmarks(profile_id,job_id)values (u,x);
 perform tests.login(u);
 assert (select id from public.local_recommended_jobs(null) limit 1)=a;
 perform tests.login(other);
 assert (select id from public.local_recommended_jobs(null) limit 1)=b;
 perform tests.superuser();
 update public.bookmarks set created_at=now()-interval '31 days' where profile_id=u;
 perform tests.login(u);
 assert (select id from public.local_recommended_jobs(null) limit 1)=b;
end $$;
