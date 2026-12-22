-- A recent save or application can break a tie between otherwise comparable
-- jobs. A dismissal counts against that category, never against a candidate.
-- Use only the viewer's existing records, without logging clicks or location.
create or replace function public.local_recommended_jobs(
  p_region text, p_district text default null,
  p_lat double precision default null, p_lng double precision default null
) returns setof public.job_feed
language sql stable security invoker set search_path=pg_catalog as $$
 with names as materialized (select public._local_places() dict),
 me as materialized (
   select p.id,p.desired_positions,p.headline,p.city,p.desired_region,p.desired_district,
          p.desired_pay_min,p.desired_pay_currency,dict,
          public._local_area(dict,p_region,p_district,null) area
     from public.profiles p cross join names where p.id=auth.uid() and p.suspended_at is null
 ),
 roles as materialized (
   select distinct public.fold_job_search(btrim(pos)) term,prior
   from (
     select unnest(array_prepend(m.headline,m.desired_positions)) pos,false prior from me m
     union all
     select e.title,true from public.experiences e join me on e.profile_id=me.id
   ) r where length(btrim(pos))>=3
 ),
 terms as materialized (
   select term,prior,case when term ~ '^[a-z]+$' then public.occupation_aliases(term) else '{}'::text[] end as aliases
   from roles where length(term)>=3
 ),
 skills as materialized (
   select distinct lower(btrim(s.name)) skill from public.profile_skills ps
   join public.skills s on s.id=ps.skill_id join me on ps.profile_id=me.id
 ),
 signals as materialized (
   select j.category_id,sign(sum(e.weight)) as interest
   from (
     select b.job_id,1 weight from public.bookmarks b join me on b.profile_id=me.id where b.created_at>now()-interval '30 days'
     union all
     select a.job_id,2 from public.applications a join me on a.applicant_id=me.id
       where a.applied_at>now()-interval '30 days' and a.current_status<>'withdrawn'
     union all
     select d.job_id,-2 from public.dismissed_jobs d join me on d.profile_id=me.id where d.dismissed_at>now()-interval '30 days'
   ) e join public.job_feed j on j.id=e.job_id
   where j.status='open' and j.salary_period is distinct from 'day' group by j.category_id
 ),
 pool as materialized (
   select f.id,f.region,f.city,f.district,f.lat,f.lng,f.boost_active,f.posted_at,
     f.skills_required,k.title_key,k.title_aliases,coalesce(a.interest,0) interest,
     case when me.desired_pay_min>0 and f.currency=me.desired_pay_currency and f.salary_period='month'
       and f.salary_display='exact' and f.salary_min>=me.desired_pay_min then 1 else 0 end pay_fit
   from public.job_feed f join public.open_discovery_keys k on k.job_id=f.id
   left join signals a on a.category_id=f.category_id cross join me
   where f.status='open' and f.salary_period is distinct from 'day'
    and not exists(select from public.applications x where x.applicant_id=me.id and x.job_id=f.id)
    and not exists(select from public.dismissed_jobs d where d.profile_id=me.id and d.job_id=f.id)
 ),
 -- Jobs in one city share normalization. Compute distances per actual pin.
 places as materialized (
   select p.*,public.location_match_score(p.region,p.district,p.city,me.desired_region,me.desired_district,me.city) loc,
     public._local_area(me.dict,p.region,p.district,p.city) area
   from (select distinct region,district,city from pool) p cross join me
 ),
 scored as materialized (
   select f.id,f.boost_active,f.posted_at,f.pay_fit,f.interest,
     public._local_job_tier(me.area,p.area,p_lat,p_lng,f.lat,f.lng) tier,
     p.loc
     +case when exists(select from terms t where not prior and
        (strpos(f.title_key,t.term)>0 or f.title_aliases && t.aliases)) then 3 else 0 end
     +case when exists(select from terms t where prior and
        (strpos(f.title_key,t.term)>0 or f.title_aliases && t.aliases)) then 2 else 0 end
     +case when cardinality(f.skills_required)>0 then least(3,(
       select count(*)::int from skills where exists(select from unnest(f.skills_required) req
         where lower(btrim(req))=skill))) else 0 end score
   from pool f join places p on array[f.region,f.district,f.city]=array[p.region,p.district,p.city]
   cross join me
 ),
 picks as materialized (
   select * from scored where score>0
   order by tier desc,score desc,pay_fit desc,interest desc,boost_active desc,posted_at desc nulls last,id limit 30
 )
 select f.* from picks p join public.job_feed f on f.id=p.id
 order by p.tier desc,p.score desc,p.pay_fit desc,p.interest desc,p.boost_active desc,p.posted_at desc nulls last,p.id;
$$;
