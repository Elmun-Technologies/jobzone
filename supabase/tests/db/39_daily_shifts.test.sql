do $$
declare co uuid:=tests.employer('boss@shift.test'); boss uuid:=tests.owner_of(co);
 worker uuid:=tests.user('worker@shift.test'); rival uuid:=tests.user('other@shift.test');
 j uuid:=tests.job(co,'Driver'); a uuid; b uuid;
begin
 update public.jobs set shift_start=now()+interval '1 hour',shift_end=now()+interval '4 hours',
 shift_pay_at=now()+interval '5 hours',shift_places=1,address_text='Chilonzor, 1',
 salary_period='day',fixed_pay=180000,salary_min=180000,salary_max=180000 where id=j;
 perform tests.login(worker);
 assert (select remaining=1 from public.shift_board where id=j);
 insert into public.applications(job_id,applicant_id) values(j,worker) returning id into a;
 perform tests.login(rival);
 insert into public.applications(job_id,applicant_id) values(j,rival) returning id into b;
 perform tests.fails(format('select public.shift_action(%L,%L)',a,'reserve'),'not_available');
 perform tests.login(boss);
 perform public.shift_action(a,'reserve');
 assert not exists(select from public.shift_board where id=j);
 perform tests.fails(format('select public.shift_action(%L,%L)',b,'reserve'),'shift_unavailable');
 perform tests.fails(format('update public.jobs set shift_places=2 where id=%L',j),'shift_terms_locked');
 perform tests.login(worker);
 assert (select count(*) from public.my_shifts)=1;
 perform tests.fails(format('select public.shift_action(%L,%L)',a,'dispute'),'invalid_transition');
 perform public.shift_action(a,'cancel');
 assert (select remaining=1 from public.shift_board where id=j);
 perform tests.login(boss);
 perform public.shift_action(b,'reserve');
 perform tests.superuser();
 -- Simulate elapsed time inside this rolled-back test transaction only.
 alter table public.jobs disable trigger shift_terms;
 update public.jobs set shift_start=now()-interval '10 hours',shift_end=now()-interval '2 hours',shift_pay_at=now()-interval '1 hour' where id=j;
 alter table public.jobs enable trigger shift_terms;
 perform tests.login(boss);
 perform public.shift_action(b,'finish');
 perform tests.login(rival);
 perform public.shift_action(b,'dispute');
 perform public.shift_action(b,'paid');
 assert (select state from public.my_shifts where id=b)='paid';
 perform tests.superuser();
 assert exists(select from public.content_reports where target_id=j and reporter_id=rival);
end $$;
