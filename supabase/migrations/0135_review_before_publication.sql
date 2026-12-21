-- Run after ownership/payment guards but before any AFTER publish effects.
-- The report id identifies the exact text seen by the reviewer. No client
-- can set the decision or publish a changed revision with an old approval.
alter table public.jobs add column review_token uuid;
create table public.publication_reviews (
  job_id uuid primary key references public.jobs on delete cascade,
  report_id bigint unique not null references public.content_reports on delete restrict
);
alter table public.publication_reviews enable row level security;
revoke all on public.publication_reviews from public, anon, authenticated;
drop trigger trg_flag_scam_job on public.jobs;
create or replace function public.flag_scam_job()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare
  prior bigint;
  signals text[];
  changed boolean := true;

begin
  new.review_token := null;
  if tg_op='UPDATE' then
    new.review_token := old.review_token;
    changed := (to_jsonb(new) - array['updated_at','posted_at','status','applicants_count','views_count','boosted_until','boost_kind','first_published_at'])
      is distinct from (to_jsonb(old) - array['updated_at','posted_at','status','applicants_count','views_count','boosted_until','boost_kind','first_published_at']);
    if not changed and old.status='open' then return new; end if;
    select report_id into prior from public.publication_reviews where job_id=new.id;
    if prior is not null and not changed and new.status='open' and public.is_admin()
      and current_setting('app.review_approval',true)=prior::text then
      new.review_token := null;
      delete from public.publication_reviews where job_id=new.id;
      return new;
    end if;
    if prior is not null and (changed or new.status='closed') then
      new.review_token := null;
      delete from public.publication_reviews where job_id=new.id;
      update public.content_reports set status='reviewed',resolved_at=now(),
        admin_note='Superseded revision' where id=prior and status='open';
    end if;
  end if;
  if new.status<>'open' and (prior is null or new.status='closed') then return new; end if;
  signals:=public.job_scam_signals(concat_ws(' ',new.title,new.description,new.responsibilities,
    new.requirements,new.benefits,new.address_text,new.skills_required,new.screening_questions),
    greatest(coalesce(new.salary_min,0),coalesce(new.salary_max,0)),new.currency,new.salary_period);
  if cardinality(signals)=0 then return new; end if;
  new.status:='draft';
  if prior is null or changed then
    new.review_token:=gen_random_uuid();
  end if;
  return new;
end $$;
-- The target must already exist for the standard report validation trigger.
create function public.file_publication_review() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare signals text[]; new_report bigint;
begin
 if tg_op='UPDATE' and old.review_token=new.review_token then return new; end if;
  signals:=public.job_scam_signals(concat_ws(' ',new.title,new.description,new.responsibilities,
    new.requirements,new.benefits,new.address_text,new.skills_required,new.screening_questions),
    greatest(coalesce(new.salary_min,0),coalesce(new.salary_max,0)),new.currency,new.salary_period);
    insert into public.content_reports(reporter_id,target_type,target_id,reason,details)
    values(null,'job',new.id,'scam','auto: '||array_to_string(signals,', ')) returning id into new_report;
    insert into public.publication_reviews values(new.id,new_report);
 return new;
end $$;
revoke all on function public.file_publication_review() from public, anon, authenticated;
create trigger file_publication_review after insert or update on public.jobs
for each row when (new.review_token is not null) execute function public.file_publication_review();
create trigger zz_publication_review before insert or update on public.jobs
for each row execute function public.flag_scam_job();

create function public.approve_job_revision(p_report bigint)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare target uuid;
begin
 if not public.is_admin() then raise exception 'admin only'; end if;
 select j.id into target from public.publication_reviews r join public.jobs j on j.id=r.job_id
 join public.content_reports cr on cr.id=r.report_id
 where r.report_id=p_report and cr.status='open' and j.status='draft' and j.blocked_at is null
 and j.posted_by is distinct from auth.uid()
 and (j.expires_at is null or j.expires_at>now())
 and exists(select from public.companies c where c.id=j.company_id and c.blocked_at is null and c.owner_id is distinct from auth.uid())
 for update of j,cr;
 if not found then raise exception 'review_unavailable'; end if;
 perform set_config('app.review_approval',p_report::text,true);
 update public.jobs set status='open',posted_at=now() where id=target;
 perform set_config('app.review_approval','',true);
 if not exists(select from public.jobs where id=target and status='open') then raise exception 'review_stale'; end if;
 perform public.admin_resolve_report(p_report,'dismissed','Approved for publication');
end $$;
revoke all on function public.approve_job_revision(bigint) from public,anon;
grant execute on function public.approve_job_revision(bigint) to authenticated;

create view public.pending_publications as
select r.report_id,j.id,j.title,j.description,j.responsibilities,j.requirements,j.benefits,
 j.salary_min,j.salary_max,j.salary_period,j.currency,j.skills_required,j.screening_questions,j.address_text
from public.publication_reviews r join public.jobs j on j.id=r.job_id where public.is_admin();
revoke all on public.pending_publications from public,anon;
grant select on public.pending_publications to authenticated;

grant select(review_token) on public.jobs to anon,authenticated;
create or replace view public.my_jobs as
select j.* from public.jobs j where exists (
 select from public.companies c where c.id=j.company_id and c.owner_id=auth.uid()
);
