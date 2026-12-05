-- 0090_application_status_notification_guard.sql
-- Only notify an applicant when someone else actually changes their
-- application's status to a non-withdrawn state.
--
-- Previously notify_application_status() (0005) fired unconditionally on every
-- application_status_history insert, which notified the applicant right after
-- they submitted their own application (0003 seeds 'submitted' with
-- changed_by = applicant_id) and right after they withdrew it themselves
-- (0059/0089 inserts 'withdrawn' with changed_by = auth.uid()), and also
-- re-sent notifications if the same status was written twice.
--
-- PostgreSQL fires AFTER INSERT row triggers alphabetically, so
-- trg_notify_application_status runs before trg_sync_application_status updates
-- applications.current_status; comparing current_status with new.status
-- suppresses no-op duplicate status writes as well as the initial 'submitted'
-- seed row.

create or replace function public.notify_application_status()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_applicant uuid;
  v_current_status text;
begin
  select applicant_id, current_status
    into v_applicant, v_current_status
    from public.applications
    where id = new.application_id;

  if v_applicant is not null
     and new.status <> 'withdrawn'
     and new.changed_by is distinct from v_applicant
     and v_current_status is distinct from new.status then
    insert into public.notifications (recipient_id, type, title, body, data)
    values (
      v_applicant,
      'application_update',
      'Application update',
      format('Your application status changed to %s', new.status),
      jsonb_build_object('application_id', new.application_id, 'status', new.status)
    );
  end if;
  return new;
end;
$$;

revoke all on function public.notify_application_status() from public, anon, authenticated;
drop trigger if exists trg_notify_application_status on public.application_status_history;
create trigger trg_notify_application_status
  after insert on public.application_status_history
  for each row execute function public.notify_application_status();
