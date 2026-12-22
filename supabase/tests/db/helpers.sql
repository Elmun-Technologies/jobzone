-- Test helpers, loaded at the top of every *.test.sql (inside its
-- transaction, so they vanish with the rollback).
--
--   select tests.user('a@x.uz')               → new auth user (profile via trigger)
--   select tests.login(uid)                   → act as that user (RLS applies)
--   select tests.login(uid, admin => true)    → … with app_metadata.role = admin
--   select tests.anon()                       → act as a signed-out visitor
--   select tests.superuser()                  → back to the migration owner
--   select tests.fails($$ sql $$, 'pattern')  → the statement must raise
--   select tests.employer('b@x.uz')           → user + company; returns company id

create schema tests;
grant usage on schema tests to public;

create function tests.user(p_email text, p_meta jsonb default '{}'::jsonb)
returns uuid language plpgsql as $$
declare v_id uuid := extensions.gen_random_uuid();
begin
  perform set_config('role', 'postgres', true);
  insert into auth.users (id, aud, role, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data)
  values (v_id, 'authenticated', 'authenticated', p_email, now(), p_meta, '{"provider":"email"}');
  return v_id;
end $$;

create function tests.login(p_uid uuid, admin boolean default false)
returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  if admin then
    update auth.users
       set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'
     where id = p_uid;
  end if;
  perform set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', p_uid,
      'role', 'authenticated',
      'aud', 'authenticated',
      'aal', case when admin then 'aal2' else 'aal1' end,
      'app_metadata', case when admin then json_build_object('role', 'admin')
                           else '{}'::json end
    )::text,
    true
  );
  perform set_config('role', 'authenticated', true);
end $$;

create function tests.anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;

create function tests.superuser() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Runs p_sql as the current role; raises unless it fails (and, when given,
-- unless the error message matches p_pattern, case-insensitive).
create function tests.fails(p_sql text, p_pattern text default null)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if p_pattern is not null and sqlerrm !~* p_pattern then
      raise exception 'expected error matching "%", got: %', p_pattern, sqlerrm;
    end if;
    return;
  end;
  raise exception 'expected this to fail, but it succeeded: %', p_sql;
end $$;

-- How many rows p_sql returns, as the current role.
create function tests.count(p_sql text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute 'select count(*) from (' || p_sql || ') s' into n;
  return n;
end $$;

-- A user with a company they own. Returns the company id.
create function tests.employer(p_email text, p_name text default 'Test Co')
returns uuid language plpgsql as $$
declare v_uid uuid; v_company uuid;
begin
  v_uid := tests.user(p_email);
  perform tests.login(v_uid);
  insert into public.companies (name, slug, owner_id)
  values (p_name, 'co-' || replace(v_uid::text, '-', ''), v_uid)
  returning id into v_company;
  perform tests.superuser();
  return v_company;
end $$;

create function tests.owner_of(p_company uuid) returns uuid
language sql as $$ select owner_id from public.companies where id = p_company $$;

-- An open job of p_company, inserted as its owner (the way both clients do).
create function tests.job(p_company uuid, p_title text default 'Omborchi',
                          p_status text default 'open')
returns uuid language plpgsql as $$
declare v_job uuid; v_owner uuid;
begin
  perform tests.superuser();
  v_owner := tests.owner_of(p_company);
  perform tests.login(v_owner);
  insert into public.jobs (company_id, posted_by, title, status, city, salary_min,
                           salary_max, currency, category_id)
  values (p_company, v_owner, p_title, p_status, 'Toshkent', 5000000, 7000000, 'UZS',
          (select id from public.job_categories order by sort_order limit 1))
  returning id into v_job;
  perform tests.superuser();
  return v_job;
end $$;

grant execute on all functions in schema tests to public;
