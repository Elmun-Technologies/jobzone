-- Stand-ins for what a Supabase project provides before our migrations run:
-- the API roles, the auth / storage / net schemas, the extensions schema and
-- the realtime publication. Shapes follow Supabase's own definitions closely
-- enough for 0001… to apply and for RLS to behave as in production:
-- auth.uid() / auth.jwt() read the same request.jwt.claims setting PostgREST
-- sets, and the API roles get the same default grants on public.
--
-- Test-only. Never applied to a real project (a real one already has all of
-- this). Used by supabase/tests/db/run.sh.

create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator login noinherit;
create role supabase_auth_admin nologin noinherit;
grant anon, authenticated, service_role to authenticator;

create schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;
create extension pgcrypto with schema extensions;
create extension pg_trgm with schema extensions;
create extension "uuid-ossp" with schema extensions;
alter database current_database_placeholder set search_path = "$user", public, extensions;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to anon, authenticated, service_role;

-- ---------------------------------------------------------------- auth
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  instance_id uuid,
  id uuid primary key,
  aud varchar(255),
  role varchar(255),
  email varchar(255) unique,
  encrypted_password varchar(255),
  email_confirmed_at timestamptz,
  phone text unique,
  phone_confirmed_at timestamptz,
  confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  raw_app_meta_data jsonb default '{}'::jsonb,
  raw_user_meta_data jsonb default '{}'::jsonb,
  is_super_admin boolean,
  is_anonymous boolean not null default false,
  is_sso_user boolean not null default false,
  banned_until timestamptz,
  deleted_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create function auth.jwt() returns jsonb
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;

create function auth.uid() returns uuid
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

create function auth.role() returns text
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;

create function auth.email() returns text
language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email')
$$;

grant execute on all functions in schema auth to anon, authenticated, service_role;

-- ------------------------------------------------------------- storage
create schema storage;
grant usage on schema storage to anon, authenticated, service_role;

create table storage.buckets (
  id text primary key,
  name text not null unique,
  owner uuid,
  public boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  avif_autodetection boolean default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table storage.objects (
  id uuid primary key default extensions.gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  owner_id text,
  metadata jsonb,
  user_metadata jsonb,
  version text,
  path_tokens text[] generated always as (string_to_array(name, '/')) stored,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  last_accessed_at timestamptz default now()
);
alter table storage.objects enable row level security;
alter table storage.buckets enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;

create function storage.foldername(name text) returns text[]
language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1 : array_length(_parts, 1) - 1];
end
$$;

create function storage.filename(name text) returns text
language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[array_length(_parts, 1)];
end
$$;

grant execute on all functions in schema storage to anon, authenticated, service_role;

-- ----------------------------------------------------------------- net
-- pg_net stand-in: records each request instead of sending it, so tests can
-- assert that a trigger fired (net.http_request_queue) without a network.
create schema net;
create table net.http_request_queue (
  id bigserial primary key,
  method text not null default 'POST',
  url text not null,
  headers jsonb,
  body jsonb,
  timeout_milliseconds int,
  created_at timestamptz default now()
);
create table net._http_response (
  id bigint,
  status_code int,
  content_type text,
  headers jsonb,
  content text,
  timed_out boolean,
  error_msg text,
  created timestamptz default now()
);

create function net.http_post(
  url text,
  body jsonb default '{}'::jsonb,
  params jsonb default '{}'::jsonb,
  headers jsonb default '{"Content-Type": "application/json"}'::jsonb,
  timeout_milliseconds int default 5000
) returns bigint
language sql as $$
  insert into net.http_request_queue (url, headers, body, timeout_milliseconds)
  values (url, headers, body, timeout_milliseconds)
  returning id
$$;

create function net.http_get(
  url text,
  params jsonb default '{}'::jsonb,
  headers jsonb default '{}'::jsonb,
  timeout_milliseconds int default 5000
) returns bigint
language sql as $$
  insert into net.http_request_queue (method, url, headers, timeout_milliseconds)
  values ('GET', url, headers, timeout_milliseconds)
  returning id
$$;

-- ------------------------------------------------------------ realtime
create publication supabase_realtime;

-- ------------------------------------------------------------ migrator
-- The server applies migrations as Supabase's `postgres`, which is not a
-- superuser: it owns the project's schema, bypasses RLS and may put triggers
-- on auth and policies on storage, nothing more. run.sh applies every
-- migration as this role, so a statement only a superuser may run fails here.
create role yolla_migrator nologin nosuperuser createdb createrole bypassrls;
grant anon, authenticated, service_role to yolla_migrator with admin option;
grant all on schema public, extensions, auth, storage, net to yolla_migrator with grant option;
grant all on all tables in schema auth, storage, net to yolla_migrator with grant option;
grant all on all sequences in schema auth, storage, net to yolla_migrator with grant option;
grant all on all functions in schema auth, storage, net, extensions to yolla_migrator with grant option;
alter table storage.objects owner to yolla_migrator;
alter table storage.buckets owner to yolla_migrator;
alter default privileges for role yolla_migrator in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role yolla_migrator in schema public
  grant all on functions to anon, authenticated, service_role;
alter default privileges for role yolla_migrator in schema public
  grant all on sequences to anon, authenticated, service_role;
alter publication supabase_realtime owner to yolla_migrator;
grant create on database current_database_placeholder to yolla_migrator;
