-- The UI considers rejected/hired final and a withdrawal irreversible. Enforce
-- those rules for all clients while preserving 0059's idempotent RPC contract.
-- Row locks serialize withdrawals with employer status-history changes.
create or replace function public.withdraw_application(p_application_id uuid)
returns void language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  v_status text;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  select current_status into v_status
    from public.applications
    where id = p_application_id and applicant_id = auth.uid()
    for update;
  if v_status is null then raise exception 'application not found'; end if;
  if v_status = 'withdrawn' then return; end if;
  if v_status in ('hired', 'rejected') then
    raise exception using errcode = 'P0001', message = 'application_withdrawal_final_status';
  end if;

  update public.applications set current_status = 'withdrawn' where id = p_application_id;
  insert into public.application_status_history (application_id, status, changed_by)
    values (p_application_id, 'withdrawn', auth.uid());
end;
$$;
revoke all on function public.withdraw_application(uuid) from public, anon;
grant execute on function public.withdraw_application(uuid) to authenticated;

-- An employer can update applications directly as well as append history. Both
-- paths must respect a prior withdrawal. The update trigger also protects
-- status changes made by the existing AFTER INSERT history sync trigger.
create or replace function public.guard_withdrawn_application_update()
returns trigger language plpgsql security invoker
set search_path = pg_catalog, public as $$
begin
  if old.current_status = 'withdrawn' and new.current_status <> 'withdrawn' then
    raise exception using errcode = 'P0001', message = 'application_already_withdrawn';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_withdrawn_application_update() from public, anon, authenticated;
drop trigger if exists trg_guard_withdrawn_application_update on public.applications;
create trigger trg_guard_withdrawn_application_update
  before update of current_status on public.applications
  for each row execute function public.guard_withdrawn_application_update();

-- Serialize status-history writes *before* the history/notification triggers
-- run. This is SECURITY INVOKER so the lookup observes the caller's RLS;
-- inaccessible application IDs do not reveal their status through this guard.
-- The existing RLS and FK constraints remain responsible for rejecting them.
create or replace function public.guard_withdrawn_status_history()
returns trigger language plpgsql security invoker
set search_path = pg_catalog, public as $$
declare
  v_status text;
begin
  select current_status into v_status from public.applications
    where id = new.application_id for update;
  if v_status = 'withdrawn' and new.status <> 'withdrawn' then
    raise exception using errcode = 'P0001', message = 'application_already_withdrawn';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_withdrawn_status_history() from public, anon, authenticated;
revoke all on table public.application_status_history from anon;
drop trigger if exists trg_guard_withdrawn_status_history on public.application_status_history;
create trigger trg_guard_withdrawn_status_history
  before insert on public.application_status_history
  for each row execute function public.guard_withdrawn_status_history();
