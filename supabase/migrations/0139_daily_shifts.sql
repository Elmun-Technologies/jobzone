-- A shift is an explicitly scheduled daily vacancy. No dates are inferred.
alter table public.jobs add column shift_start timestamptz,add column shift_end timestamptz,
 add column shift_places int,add column shift_pay_at timestamptz,
 add constraint complete_shift check(
 num_nonnulls(shift_start,shift_end,shift_places,shift_pay_at)=0 or
 (num_nonnulls(shift_start,shift_end,shift_places,shift_pay_at)=4 and
 shift_places between 1 and 500 and shift_start<shift_end and shift_end<=shift_start+interval '24 hours'
 and shift_pay_at between shift_end and shift_end+interval '7 days'
 and isfinite(shift_start) and fixed_pay is not null and salary_period is not distinct from 'day'
 and nullif(btrim(address_text),'') is not null and source_name is null));
grant select(shift_start,shift_end,shift_places,shift_pay_at) on public.jobs to anon,authenticated;
create or replace view public.my_jobs as
select j.*, exists(select from public.publication_reviews r join public.content_reports cr on cr.id=r.report_id
 where r.job_id=j.id and cr.status<>'open') as review_declined from public.jobs j where exists
(select from public.companies c where c.id=j.company_id and c.owner_id=auth.uid());

create table public.shift_bookings(
 application_id uuid primary key references public.applications on delete cascade,
 job_id uuid not null references public.jobs on delete cascade,
 state text not null check(state in ('reserved','finished','paid','disputed','cancelled')),
 updated_at timestamptz not null default now()
);
create index shift_taken on public.shift_bookings(job_id) where state<>'cancelled';
alter table public.shift_bookings enable row level security;
revoke all on public.shift_bookings from public,anon,authenticated;

create function public.check_shift() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare j public.jobs%rowtype;
begin
 if tg_table_name='jobs' then
  if tg_op='UPDATE' and old.shift_start is not null and
   (old.shift_start,old.shift_end,old.shift_places,old.shift_pay_at,old.fixed_pay,old.bonus_cap,old.currency,old.address_text,old.company_id)
      is distinct from (new.shift_start,new.shift_end,new.shift_places,new.shift_pay_at,new.fixed_pay,new.bonus_cap,new.currency,new.address_text,new.company_id)
      and exists(select from public.shift_bookings where job_id=new.id and state<>'cancelled')
      then raise exception 'shift_terms_locked'; end if;
  if new.shift_start is not null and (tg_op='INSERT' or old.shift_start is distinct from new.shift_start)
    and new.shift_start<=now() then raise exception 'shift_in_past'; end if;
 else
  select * into j from public.jobs where id=new.job_id and shift_start is not null for update;
  if found and (j.shift_start<=now() or (select count(*) from public.shift_bookings where job_id=j.id and state<>'cancelled')>=j.shift_places)
   then raise exception 'shift_full_or_started'; end if;
 end if;
 return new;
end $$;
revoke all on function public.check_shift() from public,anon,authenticated;
create trigger shift_terms before insert or update on public.jobs for each row execute function public.check_shift();
create trigger shift_entry before insert on public.applications for each row execute function public.check_shift();

create function public.shift_action(p_id uuid,p_action text) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare a public.applications%rowtype; j public.jobs%rowtype; boss uuid; actor uuid:=auth.uid(); st text; result text;
begin
 select * into a from public.applications where id=p_id for update;
 select * into j from public.jobs where id=a.job_id and shift_start is not null for update;
 select owner_id into boss from public.companies where id=j.company_id and blocked_at is null;
 if actor is null or boss is null or actor not in (boss,a.applicant_id) or boss=a.applicant_id then raise exception 'not_available'; end if;
 select state into st from public.shift_bookings where application_id=p_id;
 if p_action='reserve' and actor=boss and st is null then
   if j.status<>'open' or j.blocked_at is not null or j.shift_start<=now() or j.expires_at<=now()
     or a.current_status not in ('submitted','viewed','shortlisted','interview','offer')
     or (select count(*) from public.shift_bookings where job_id=j.id and state<>'cancelled')>=j.shift_places
   then raise exception 'shift_unavailable'; end if;
   perform pg_advisory_xact_lock(hashtext('shift:'||a.applicant_id::text));
   if exists(select from public.shift_bookings b join public.applications ap on ap.id=b.application_id join public.jobs x on x.id=b.job_id
       where ap.applicant_id=a.applicant_id and b.state='reserved' and x.shift_start<j.shift_end and j.shift_start<x.shift_end)
   then raise exception 'overlapping_shift'; end if;
   result:='reserved';
   insert into public.shift_bookings(application_id,job_id,state) values(p_id,j.id,result);
   if a.current_status<>'offer' then
    insert into public.application_status_history(application_id,status,changed_by) values(p_id,'offer',actor);
   end if;
 elsif p_action='cancel' and st='reserved' and j.shift_start>now() then result:='cancelled';
 elsif p_action='finish' and actor=boss and st='reserved' and j.shift_end<=now() then result:='finished';
 elsif p_action='paid' and actor=a.applicant_id and st in ('reserved','finished','disputed') and j.shift_end<=now() then result:='paid';
 elsif p_action='dispute' and actor=a.applicant_id and st in ('reserved','finished') and j.shift_pay_at<=now() then
   result:='disputed';
   insert into public.content_reports(reporter_id,target_type,target_id,reason,details)
    values(actor,'job',j.id,'other','Smena haqi berilmadi · '||a.id::text) on conflict (reporter_id,target_type,target_id) where status='open' and reporter_id is not null
    do update set details=left(excluded.details||' · '||coalesce(content_reports.details,''),500);
 else raise exception 'invalid_transition'; end if;
 update public.shift_bookings set state=result,updated_at=now() where application_id=p_id;
 insert into public.notifications(recipient_id,type,title,body,data)
 values(case when actor=boss then a.applicant_id else boss end,'system',j.title,
 case result when 'reserved' then 'Smena tasdiqlandi' when 'cancelled' then 'Smena bekor qilindi'
 when 'finished' then 'Smena yakunlandi' when 'paid' then 'To‘lov tasdiqlandi' else 'To‘lov bo‘yicha murojaat' end,
 jsonb_build_object('application_id',p_id,'shift',result));
end $$;
revoke all on function public.shift_action(uuid,text) from public,anon;
grant execute on function public.shift_action(uuid,text) to authenticated;

create function public.release_shift() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 update public.shift_bookings b set state='cancelled',updated_at=now() from public.jobs j
 where b.application_id=new.id and b.job_id=j.id and j.shift_start>now() and b.state='reserved';
 return new;
end $$;
revoke all on function public.release_shift() from public,anon,authenticated;
create trigger release_shift after update of current_status on public.applications for each row
 when(new.current_status in ('withdrawn','rejected')) execute function public.release_shift();

create view public.shift_board as
select j.id,j.title,j.shift_start,j.shift_end,j.shift_pay_at,j.fixed_pay,j.currency,j.city,j.region,j.address_text,
 (j.shift_places-b.taken) as remaining
from public.jobs j join public.companies c on c.id=j.company_id
cross join lateral(select count(*) taken from public.shift_bookings where job_id=j.id and state<>'cancelled') b
where j.shift_start>now() and j.shift_places>b.taken and j.blocked_at is null and c.blocked_at is null
 and j.status='open' and (j.expires_at is null or j.expires_at>now())
 and not exists(select from public.dismissed_jobs d where d.profile_id=auth.uid() and d.job_id=j.id);
grant select on public.shift_board to anon,authenticated;

create view public.my_shifts as
select a.id,j.title,j.shift_start,j.shift_end,j.shift_pay_at,j.fixed_pay,j.currency,j.address_text,b.state,
 case when c.owner_id=auth.uid() then p.full_name else c.name end as participant,c.owner_id=auth.uid() as employer
from public.applications a join public.jobs j on j.id=a.job_id join public.companies c on c.id=j.company_id
join public.profiles p on p.id=a.applicant_id left join public.shift_bookings b on b.application_id=a.id
where j.shift_start is not null and auth.uid() in (a.applicant_id,c.owner_id)
 and (b.state is not null or (a.current_status in ('submitted','viewed','shortlisted','interview','offer')
 and j.status='open' and j.blocked_at is null and c.blocked_at is null and j.shift_start>now()));
revoke all on public.my_shifts from public,anon;
grant select on public.my_shifts to authenticated;
