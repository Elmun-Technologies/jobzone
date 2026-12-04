-- Validate every application insert, including mobile and direct API writes.
-- Lock the job until insertion completes so requirements cannot change between
-- the check and the insert. The existing AFTER trigger updates this same row.
create or replace function public.validate_application_insert()
returns trigger
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  listing public.jobs%rowtype;
  company_blocked_at timestamptz;
  caller_role text := coalesce(nullif(current_setting('role', true), 'none'), session_user);
  question jsonb;
  answer jsonb;
  answer_text text;
begin
  -- BEFORE triggers run before RLS WITH CHECK, and Supabase grants default
  -- table privileges to anon/authenticated. Reject unauthenticated or forged
  -- applicant writes before locking rows or disclosing job/résumé state.
  if caller_role = 'anon'
     or (caller_role = 'authenticated'
         and auth.uid() is distinct from new.applicant_id) then
    raise exception using errcode = '42501', message = 'new row violates row-level security policy for table "applications"';
  end if;
  select * into listing from public.jobs where id = new.job_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'application_job_unavailable';
  end if;
  select blocked_at into company_blocked_at
    from public.companies where id = listing.company_id for share;
  if not found or company_blocked_at is not null
     or listing.status <> 'open' or listing.blocked_at is not null
     or (listing.expires_at is not null and listing.expires_at <= now()) then
    raise exception using errcode = 'P0001', message = 'application_job_unavailable';
  end if;

  if new.resume_id is not null and not exists (
    select 1 from public.resumes r
    where r.id = new.resume_id and r.profile_id = new.applicant_id
  ) then
    raise exception using errcode = 'P0001', message = 'application_invalid_resume';
  end if;

  if listing.require_cover_letter and
     (new.cover_letter is null or new.cover_letter !~ '[^[:space:]]') then
    raise exception using errcode = 'P0001', message = 'application_requirements_changed';
  end if;
  if jsonb_typeof(new.answers) is distinct from 'object'
     or jsonb_typeof(listing.screening_questions) is distinct from 'array' then
    raise exception using errcode = 'P0001', message = 'application_requirements_changed';
  end if;

  for question in select value from jsonb_array_elements(listing.screening_questions) loop
    if question -> 'required' is distinct from 'true'::jsonb then continue; end if;
    if jsonb_typeof(question -> 'id') is distinct from 'string'
       or coalesce(question ->> 'id', '') = '' then
      raise exception using errcode = 'P0001', message = 'application_requirements_changed';
    end if;
    answer := new.answers -> (question ->> 'id');
    answer_text := answer #>> '{}';
    if answer is null or jsonb_typeof(answer) not in ('string', 'boolean')
       or answer_text !~ '[^[:space:]]' then
      raise exception using errcode = 'P0001', message = 'application_requirements_changed';
    end if;
    answer_text := regexp_replace(answer_text, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    -- Flutter sends booleans for yes/no; web sends "yes" / "no" strings.
    if question ->> 'type' = 'yesno' then
      if not (jsonb_typeof(answer) = 'boolean' or
        (jsonb_typeof(answer) = 'string' and answer_text in ('yes', 'no'))) then
        raise exception using errcode = 'P0001', message = 'application_requirements_changed';
      end if;
    elsif jsonb_typeof(answer) <> 'string' then
      raise exception using errcode = 'P0001', message = 'application_requirements_changed';
    end if;
    if question ->> 'type' in ('choice', 'multiple_choice')
       and jsonb_typeof(question -> 'options') = 'array' then
      if jsonb_array_length(question -> 'options') > 0
         and not ((question -> 'options') @> jsonb_build_array(answer_text)) then
        raise exception using errcode = 'P0001', message = 'application_requirements_changed';
      end if;
    end if;
  end loop;
  return new;
end;
$$;

-- Triggers don't require caller EXECUTE privileges; do not expose an RPC.
revoke all on function public.validate_application_insert() from public, anon, authenticated;
revoke all on table public.applications from anon;
drop trigger if exists trg_validate_application_insert on public.applications;
create trigger trg_validate_application_insert before insert on public.applications
  for each row execute function public.validate_application_insert();
