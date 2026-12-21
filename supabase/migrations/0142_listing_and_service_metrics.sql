-- Completeness is a measure of disclosed terms, never a fraud verdict.
create function public.listing_completeness(j public.jobs) returns integer
language sql immutable set search_path=pg_catalog as $$
 select (case when length(btrim(j.title))>=3 then 10 else 0 end
 + case when length(btrim(j.description))>=60 then 15 else 0 end
 + case when j.category_id is not null then 10 else 0 end
 + case when nullif(btrim(coalesce(j.region,j.city)),'') is not null or j.working_model='remote' then 15 else 0 end
 + case when j.job_type is not null then 10 else 0 end
 + case when j.schedule_pattern is not null or j.shift_start is not null then 10 else 0 end
 + case when j.salary_display='exact' and j.salary_min>0 then 15 else 0 end
 + case when j.fixed_pay>0 then 5 else 0 end
 + case when cardinality(j.skills_required)>0 or length(btrim(j.requirements))>=10 then 10 else 0 end)
$$;
revoke all on function public.listing_completeness(public.jobs) from public,anon,authenticated;

-- Old records remain available for a human decision, without writing any
-- moderation state or exposing contacts to a general dashboard.
create function public.review_inventory(p_limit int default 50,p_offset int default 0)
returns table(job_id uuid,title text,signals text[],quality integer,source_import boolean)
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not public.is_admin() then raise exception 'admin only'; end if;
 return query
 with active as materialized (
 select j.*,count(*) over(partition by j.import_fingerprint,j.region,j.currency,j.salary_period) as copies
 from public.jobs j where j.status='open' and j.blocked_at is null and (j.expires_at is null or j.expires_at>now())
 ), checks as materialized (
 select j.id,j.title,
  public.job_scam_signals(concat_ws(' ',j.title,j.description,j.responsibilities,j.requirements,j.benefits,
    j.address_text,j.skills_required,j.screening_questions),greatest(j.salary_min,j.salary_max,0),j.currency,j.salary_period)
  || array_remove(array[
   case when j.import_fingerprint is not null and j.copies>1 then 'duplicate' end,
   case when j.salary_min>j.salary_max or least(j.salary_min,j.salary_max)<0 then 'invalid_pay' end,
   case when j.salary_period='month' and j.currency='UZS' and j.salary_max between 1 and 500000 then 'check_unit' end,
   case when j.source_name is not null and j.posted_at<now()-interval '30 days' then 'stale_import' end,
   case when j.source_name is not null and not j.show_phone_on_listing and j.source_contact is null then 'no_contact' end
  ],null) flags,j.source_name is not null imported
 from active j)
 select x.id,x.title::text,x.flags,public.listing_completeness(j),x.imported
 from checks x join public.jobs j on j.id=x.id where cardinality(x.flags)>0
 order by cardinality(x.flags) desc,x.id
 limit least(100,greatest(1,p_limit)) offset greatest(0,p_offset);
end $$;
revoke all on function public.review_inventory(int,int) from public,anon;
grant execute on function public.review_inventory(int,int) to authenticated;

-- Aggregate operational counts, no analytics identifiers or raw CV data.
create function public.hiring_metrics() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare today date:=(now() at time zone 'Asia/Tashkent')::date;
begin
 if not public.is_admin() then raise exception 'admin only'; end if;
 return (
 with cohort as materialized (
   select a.id,a.applicant_id,a.applied_at from public.applications a
    where a.applied_at >= ((today-29)::timestamp at time zone 'Asia/Tashkent') and a.applied_at<=now()
 ), journeys as (
   select c.id,c.applicant_id,c.applied_at,
    bool_or(h.status='interview') as interview,bool_or(h.status='hired') as hired
    from cohort c left join public.application_status_history h on h.application_id=c.id group by 1,2,3
 ), recurring as (
   select applicant_id from journeys group by 1 having max(applied_at)-min(applied_at)>=interval '7 days'
 )
 select jsonb_build_object(
  'views',(select coalesce(sum(views),0) from public.job_view_days where day between today-29 and today),
  'applications',count(*),'interviews',count(*) filter(where interview),'hires',count(*) filter(where hired),
  'applicants',count(distinct applicant_id),'returned',(select count(*) from recurring),
  'unpaid',(select count(*) from public.shift_bookings where state='disputed')
 ) from journeys);
end $$;
revoke all on function public.hiring_metrics() from public,anon;
grant execute on function public.hiring_metrics() to authenticated;

create or replace function public.job_insights(p_id uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
 with target as (
   select j.*,public.listing_completeness(j) as quality from public.jobs j join public.companies c on c.id=j.company_id
    where j.id=p_id and j.status='open' and j.blocked_at is null and c.blocked_at is null
    and (j.expires_at is null or j.expires_at>now())
 ), replies as (
   select a.id,min(h.changed_at)-a.applied_at as delay
   from target t join public.jobs j on j.company_id=t.company_id
   join public.applications a on a.job_id=j.id
   join public.application_status_history h on h.application_id=a.id
   where a.applied_at>=now()-interval '90 days' and h.status not in ('submitted','viewed','withdrawn')
   and h.changed_at between a.applied_at and now()
   group by a.id
 ), eligible as (
   select a.id from target t join public.jobs j on j.company_id=t.company_id
   join public.applications a on a.job_id=j.id
   where a.applied_at between now()-interval '90 days' and now()-interval '48 hours'
     and a.current_status<>'withdrawn'
 ), shifts as (
   select b.state from target t join public.jobs j on j.company_id=t.company_id
   join public.shift_bookings b on b.job_id=j.id
   where j.shift_pay_at between now()-interval '90 days' and now() and b.state<>'cancelled'
 ), market as (
   select f.salary_min from target t join public.job_feed f on f.region=t.region and f.category_id=t.category_id
   and f.currency=t.currency and f.salary_period=t.salary_period and f.salary_gross=t.salary_gross
   where f.status='open' and f.salary_display='exact' and f.salary_min>0 and f.id<>t.id
 ), mine as (
   select public.fold_job_search(s.name) as skill from public.profile_skills ps join public.skills s on s.id=ps.skill_id
   where ps.profile_id=auth.uid()
 )
 select jsonb_build_object(
  'quality',quality,
  'prompt_rate',(select round(100.0*count(*) filter(where r.delay<=interval '48 hours')/nullif(count(*),0))
   from eligible e left join replies r on r.id=e.id having count(*)>=5),
  'paid_rate',(select round(100.0*count(*) filter(where state='paid')/nullif(count(*),0)) from shifts having count(*)>=5),
  'fixed',case when salary_display='exact' then fixed_pay end,
  'bonus',case when salary_display='exact' then bonus_cap end,
  'reply_hours',(select round(extract(epoch from avg(delay))/3600,1) from replies having count(*)>=5),
  'replies',(select count(*) from replies having count(*)>=5),
  'median',(select percentile_disc(0.5) within group(order by salary_min) from market having count(*)>=5),
  'sample',(select count(*) from market having count(*)>=5),
  'matched',case when auth.uid() is not null then array(select distinct x from unnest(skills_required)x where public.fold_job_search(x) in (select skill from mine)) end,
  'missing',case when auth.uid() is not null then array(select distinct x from unnest(skills_required)x where public.fold_job_search(x) not in (select skill from mine)) end)
 from target
$$;
revoke all on function public.job_insights(uuid) from public;
grant execute on function public.job_insights(uuid) to anon,authenticated;
