do $$
declare co uuid:=tests.employer('drill@example.test'); u uuid:=tests.user('reader@example.test');
begin
 insert into public.jobs(company_id,posted_by,title,status,city,salary_min,salary_max,currency,category_id)
 select co,tests.owner_of(co),case when i%10=0 then 'Водитель' else 'Operator' end||' '||i,
        'open','Toshkent',5000000,7000000,'UZS',(select id from public.job_categories limit 1)
 from generate_series(1,10000) i;
 update public.profiles set headline='driver',desired_region='Toshkent shahri' where id=u;
 perform tests.login(u);
 perform public.complete_lesson('spreadsheet',2);
end $$;
