-- Only amounts explicitly declared by the employer are treated as guaranteed.
alter table public.jobs add column fixed_pay numeric,add column bonus_cap numeric,
 add constraint pay_breakdown check (
   (fixed_pay is null and bonus_cap is null) or
   (fixed_pay is not null and fixed_pay>0 and fixed_pay<=100000000000
    and coalesce(bonus_cap,0) between 0 and 100000000000
    and salary_min is not distinct from fixed_pay
    and salary_max is not distinct from fixed_pay+coalesce(bonus_cap,0)));
grant select(fixed_pay,bonus_cap) on public.jobs to anon,authenticated;
create or replace view public.my_jobs as
select j.* from public.jobs j where exists
(select from public.companies c where c.id=j.company_id and c.owner_id=auth.uid());

create table public.interview_offers(
 application_id uuid primary key references public.applications on delete cascade,
 owner_id uuid not null references public.profiles on delete cascade,
 slots timestamptz[] not null,
 chosen timestamptz,
 revision uuid not null default gen_random_uuid(),
 state text not null check(state in ('offered','accepted','declined','cancelled')),
 check (chosen is null or chosen=any(slots))
);
create unique index one_interview_at_a_time on public.interview_offers(owner_id,chosen) where state='accepted';
alter table public.interview_offers enable row level security;
revoke all on public.interview_offers from public, anon, authenticated;

-- Row locks serialize accept, reschedule and withdrawal. Revision checks
-- prevent an old screen from confirming a time the employer has replaced.
create function public.interview_reply(p_application uuid, p_action text,
 p_revision uuid default null,p_slots timestamptz[] default null,p_time timestamptz default null)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid:=auth.uid(); item record; prev public.interview_offers%rowtype; recipient uuid;
begin
 select a.applicant_id,a.current_status,c.owner_id,j.title into item
 from public.applications a join public.jobs j on j.id=a.job_id join public.companies c on c.id=j.company_id
 where a.id=p_application and actor in (a.applicant_id,c.owner_id)
 and j.blocked_at is null and c.blocked_at is null and j.status='open'
 and a.current_status in ('submitted','viewed','shortlisted','interview')
 for update of a;
 if not found or item.owner_id is null or item.owner_id=item.applicant_id then raise exception 'not_available'; end if;
 select * into prev from public.interview_offers where application_id=p_application;
 if prev.revision is distinct from p_revision then raise exception 'stale_offer'; end if;
 if p_action='offer' and actor=item.owner_id then
   if p_slots is null or cardinality(p_slots) not between 1 and 2 or
      exists(select from unnest(p_slots) t where t is null or t<=now() or t>now()+interval '90 days') or
      cardinality(p_slots)<>(select count(distinct t) from unnest(p_slots)t)
      or prev.state='accepted' then raise exception 'invalid_slots'; end if;
   insert into public.interview_offers(application_id,owner_id,slots,state)
   values(p_application,actor,p_slots,'offered')
   on conflict(application_id) do update set slots=excluded.slots,owner_id=actor,
     state='offered',chosen=null,revision=gen_random_uuid();
   if item.current_status<>'interview' then
    insert into public.application_status_history(application_id,status,changed_by)
      values(p_application,'interview',actor);
   end if;
 elsif prev.state='offered' and actor=item.applicant_id and p_action in ('accept','decline') then
   if p_action='accept' then
     if not coalesce(p_time=any(prev.slots) and p_time>now(),false) then raise exception 'invalid_slot'; end if;
     perform pg_advisory_xact_lock(hashtext('calendar:'||actor::text));
     if exists(select from public.interview_offers o join public.applications a on a.id=o.application_id
       where a.applicant_id=actor and o.state='accepted' and o.chosen=p_time) then raise exception 'time_taken'; end if;
   end if;
   update public.interview_offers set state=case when p_action='accept' then 'accepted' else 'declined' end,
    chosen=case when p_action='accept' then p_time end,revision=gen_random_uuid() where application_id=p_application;
 elsif p_action='cancel' and prev.state in ('accepted','offered') then
   update public.interview_offers set state='cancelled',chosen=null,revision=gen_random_uuid() where application_id=p_application;
 else raise exception 'not_available'; end if;
 recipient:=case when actor=item.owner_id then item.applicant_id else item.owner_id end;
 insert into public.notifications(recipient_id,type,title,body,data) values
 (recipient,'system','Suhbat vaqti · '||item.title,
 case p_action when 'offer' then 'Suhbat uchun vaqt taklif qilindi.' when 'accept' then 'Suhbat tasdiqlandi.'
 when 'decline' then 'Boshqa vaqt kerak.' else 'Suhbat bekor qilindi.' end,
 jsonb_build_object('application_id',p_application,'interview',p_action));
end $$;
revoke all on function public.interview_reply(uuid,text,uuid,timestamptz[],timestamptz) from public,anon;
grant execute on function public.interview_reply(uuid,text,uuid,timestamptz[],timestamptz) to authenticated;
create function public.close_interview() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 update public.interview_offers set chosen=null,state='cancelled',revision=gen_random_uuid()
 where application_id=new.id and state in ('accepted','offered');
 return new;
end $$;
revoke all on function public.close_interview() from public,anon,authenticated;
create trigger close_interview after update of current_status on public.applications
for each row when(new.current_status in ('rejected','withdrawn','hired','offer')) execute function public.close_interview();

create function public.hiring_inbox(employer boolean)
returns table(application_id uuid,job_id uuid,title text,participant text,applied_at timestamptz,
 overdue boolean,slots timestamptz[],chosen timestamptz,revision uuid,state text)
language sql stable security definer set search_path=pg_catalog as $$
 select a.id,j.id,j.title,case when employer then p.full_name else c.name end,a.applied_at,
 a.applied_at<=now()-interval '48 hours' and a.current_status in ('submitted','viewed')
 and not exists(select from public.application_status_history h where h.application_id=a.id and h.status not in ('submitted','viewed')),
 o.slots,o.chosen,o.revision,o.state
 from public.applications a join public.jobs j on j.id=a.job_id join public.companies c on c.id=j.company_id
 join public.profiles p on p.id=a.applicant_id
 left join public.interview_offers o on o.application_id=a.id and o.owner_id=c.owner_id
 where j.status='open' and j.blocked_at is null and c.blocked_at is null
 and a.current_status in ('submitted','viewed','shortlisted','interview')
 and ((employer and c.owner_id=auth.uid()) or (not employer and a.applicant_id=auth.uid() and o.application_id is not null))
 order by 6 desc,a.applied_at,a.id
$$;
revoke all on function public.hiring_inbox(boolean) from public,anon;
grant execute on function public.hiring_inbox(boolean) to authenticated;

-- Only return aggregates at a minimum sample size. Never include another
-- applicant's details or the current user's private coordinates.
create function public.job_insights(p_id uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
 with target as (
   select j.* from public.jobs j join public.companies c on c.id=j.company_id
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
 ), market as (
   select f.salary_min from target t join public.job_feed f on f.region=t.region and f.category_id=t.category_id
   and f.currency=t.currency and f.salary_period=t.salary_period and f.salary_gross=t.salary_gross
   where f.status='open' and f.salary_min>0 and f.id<>t.id
 ), mine as (
   select public.fold_job_search(s.name) as skill from public.profile_skills ps join public.skills s on s.id=ps.skill_id
   where ps.profile_id=auth.uid()
 )
 select jsonb_build_object('fixed',fixed_pay,'bonus',bonus_cap,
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
