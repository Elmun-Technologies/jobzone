-- 0102_application_owner_notify_and_lock.sql
--
-- Two gaps found by supabase/tests/db/03_applications.test.sql, run against a
-- real Postgres with every migration applied from zero.
--
-- 1) The employer never heard about a new application.
--    on_application_insert() (0003) only bumps applicants_count and seeds the
--    'submitted' history row; 0090 then (correctly) keeps that seed row from
--    notifying the applicant. Nobody told the job's owner. An employer had to
--    open the cabinet to find out someone applied — the one event a hiring
--    marketplace must deliver at once.
--
--    The owner now gets a 'new_applicant' notification. Like every other row,
--    it reaches Telegram / push / email through the notify_dispatch trigger
--    (0026) and notification_settings (push_application / email_application).
--    The title/body stored here are an Uzbek fallback; all three readers
--    (notify-dispatch, web, mobile) rebuild the text in the reader's language
--    from data.applicant_name and data.job_title.
--
-- 2) An employer could rewrite an application.
--    The "applications update by job owner" policy (0027) let a job owner
--    UPDATE any column of an application to their vacancy — move it to
--    another person (applicant_id), another job, or rewrite the cover letter
--    and screening answers. Neither client updates applications directly:
--    status moves through application_status_history inserts, synced by the
--    definer trigger sync_application_status(), and withdrawal is the definer
--    RPC withdraw_application(). The policy is dropped, and a BEFORE UPDATE
--    guard keeps what the applicant wrote fixed for the API roles even if a
--    future policy reopens UPDATE.

-- ---------------------------------------------------------------------------
-- 2) Lock the application
-- ---------------------------------------------------------------------------
drop policy if exists "applications update by job owner" on public.applications;

create or replace function public.guard_application_identity()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
begin
  -- Definer functions (status sync, withdrawal) run as the table owner, so
  -- this only binds requests that arrive straight from the API.
  if current_user in ('anon', 'authenticated')
     and (new.applicant_id is distinct from old.applicant_id
          or new.job_id is distinct from old.job_id
          or new.resume_id is distinct from old.resume_id
          or new.cover_letter is distinct from old.cover_letter
          or new.answers is distinct from old.answers
          or new.applied_at is distinct from old.applied_at) then
    raise exception using errcode = '42501', message = 'application_fields_locked';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_application_identity() from public, anon, authenticated;

drop trigger if exists trg_guard_application_identity on public.applications;
create trigger trg_guard_application_identity
  before update on public.applications
  for each row execute function public.guard_application_identity();

-- ---------------------------------------------------------------------------
-- 1) Tell the employer
-- ---------------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type in ('application_update', 'message', 'job_match', 'review', 'system',
                  'new_applicant'));

create or replace function public.on_application_insert()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_owner uuid;
  v_title text;
  v_name text;
begin
  update public.jobs set applicants_count = applicants_count + 1 where id = new.job_id;
  insert into public.application_status_history (application_id, status, changed_by)
  values (new.id, new.current_status, new.applicant_id);

  select c.owner_id, j.title
    into v_owner, v_title
    from public.jobs j
    join public.companies c on c.id = j.company_id
   where j.id = new.job_id;

  select nullif(btrim(p.full_name), '')
    into v_name
    from public.profiles p
   where p.id = new.applicant_id;

  -- An owner applying to their own vacancy (a test, usually) is not news.
  if v_owner is not null and v_owner <> new.applicant_id then
    insert into public.notifications (recipient_id, type, title, body, data)
    values (
      v_owner,
      'new_applicant',
      'Yangi ariza',
      format('%s «%s» vakansiyasiga ariza topshirdi',
             coalesce(v_name, 'Nomzod'), coalesce(v_title, '')),
      jsonb_build_object(
        'application_id', new.id,
        'job_id', new.job_id,
        'job_title', v_title,
        'applicant_name', v_name
      )
    );
  end if;
  return new;
end;
$$;
revoke all on function public.on_application_insert() from public, anon, authenticated;
