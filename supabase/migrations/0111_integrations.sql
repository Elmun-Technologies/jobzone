-- 0111_integrations.sql
-- Integration keys are entered in the admin panel (web /admin/integrations),
-- not in the server's environment.
--
-- Until now a third-party key (the Claude API key the vacancy import and the
-- AI writers use, the Telegram bot token) reached the edge functions only as
-- an environment variable of the backend stack: someone had to open the
-- hosting panel, paste it and redeploy. The team runs the product from the
-- admin panel, so the key is now saved there.
--
-- * `private.integration_secrets` holds the values. The `private` schema is
--   not exposed through the API and no client role has a grant on it.
-- * An admin saves or removes a key through definer RPCs; both are audited
--   (the audit row records the key's name and its last four characters,
--   never the value).
-- * `admin_integrations()` lists every known key with whether it is set, its
--   last four characters and who saved it. No function returns a value to a
--   signed-in user: a key can be replaced, not read back.
-- * `integration_secret(name)` returns the value to the service role only.
--   Edge functions read through it (`_shared/integrations.ts`); a key saved
--   here wins over the same key in the environment, which stays as a
--   fallback so nothing already configured stops working.

create schema if not exists private;

create table if not exists private.integration_secrets (
  name       text primary key,
  value      text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
revoke all on private.integration_secrets from public, anon, authenticated;

-- The keys the panel knows. One list, so a typo cannot create a row that no
-- function ever reads.
create or replace function public.integration_names()
returns text[] language sql immutable as $$
  select array['anthropic_api_key', 'telegram_bot_token']
$$;

-- ---------------------------------------------------------------------------
-- Admin: save / replace a key.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_integration_secret(
  p_name text, p_value text
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_value text := btrim(coalesce(p_value, ''));
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_name is null or not (p_name = any (public.integration_names())) then
    raise exception 'unknown integration';
  end if;
  -- A key is one token: no spaces or line breaks inside (a pasted sentence or
  -- two keys at once), and long enough to be one.
  if v_value !~ '^[[:graph:]]+$' or length(v_value) not between 20 and 400 then
    raise exception 'invalid key';
  end if;

  insert into private.integration_secrets (name, value, updated_at, updated_by)
    values (p_name, v_value, now(), auth.uid())
  on conflict (name) do update
    set value = excluded.value, updated_at = now(), updated_by = auth.uid();

  perform public.admin_audit(
    'integration.set', 'integration', p_name,
    jsonb_build_object('ends_with', right(v_value, 4))
  );
end;
$$;
revoke all on function public.admin_set_integration_secret(text, text) from public, anon;
grant execute on function public.admin_set_integration_secret(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin: remove a key (the environment's value, if any, applies again).
-- ---------------------------------------------------------------------------
create or replace function public.admin_clear_integration_secret(p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_found boolean;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_name is null or not (p_name = any (public.integration_names())) then
    raise exception 'unknown integration';
  end if;

  delete from private.integration_secrets where name = p_name;
  v_found := found;
  if v_found then
    perform public.admin_audit('integration.clear', 'integration', p_name, '{}'::jsonb);
  end if;
end;
$$;
revoke all on function public.admin_clear_integration_secret(text) from public, anon;
grant execute on function public.admin_clear_integration_secret(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin: the list. Never the value.
-- ---------------------------------------------------------------------------
create or replace function public.admin_integrations()
returns table (
  name            text,
  is_set          boolean,
  ends_with       text,
  updated_at      timestamptz,
  updated_by_name text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return query
    select n.name,
           s.name is not null,
           case when s.name is not null then right(s.value, 4) end,
           s.updated_at,
           p.full_name
      from unnest(public.integration_names()) with ordinality as n(name, ord)
      left join private.integration_secrets s on s.name = n.name
      left join public.profiles p on p.id = s.updated_by
     order by n.ord;
end;
$$;
revoke all on function public.admin_integrations() from public, anon;
grant execute on function public.admin_integrations() to authenticated;

-- ---------------------------------------------------------------------------
-- Service role: the value, for the edge functions.
-- ---------------------------------------------------------------------------
create or replace function public.integration_secret(p_name text)
returns text language sql stable security definer set search_path = public as $$
  select value from private.integration_secrets where name = p_name
$$;
revoke all on function public.integration_secret(text) from public, anon, authenticated;
grant execute on function public.integration_secret(text) to service_role;

-- ---------------------------------------------------------------------------
-- The Claude model every AI feature uses (import, job text, résumé reading).
-- ---------------------------------------------------------------------------
-- Chosen in the same admin page, so the team can trade quality for price
-- without a deploy. Stored as platform_settings['claude_model'] =
-- {"model": "<id>"}; anything missing or unknown reads as the default.

create or replace function public.claude_model_names()
returns text[] language sql immutable as $$
  select array['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']
$$;

create or replace function public.claude_model()
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.value ->> 'model'
       from public.platform_settings s
      where s.key = 'claude_model'
        and (s.value ->> 'model') = any (public.claude_model_names())),
    'claude-opus-5-5'
  )
$$;
revoke all on function public.claude_model() from public, anon;
grant execute on function public.claude_model() to authenticated, service_role;

create or replace function public.admin_set_claude_model(p_model text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_from text := public.claude_model();
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_model is null or not (p_model = any (public.claude_model_names())) then
    raise exception 'unknown model';
  end if;

  insert into public.platform_settings (key, value, updated_at, updated_by)
    values ('claude_model', jsonb_build_object('model', p_model), now(), auth.uid())
  on conflict (key) do update
    set value = excluded.value, updated_at = now(), updated_by = auth.uid();

  if v_from is distinct from p_model then
    perform public.admin_audit(
      'integration.model', 'integration', 'claude_model',
      jsonb_build_object('from', v_from, 'to', p_model)
    );
  end if;
end;
$$;
revoke all on function public.admin_set_claude_model(text) from public, anon;
grant execute on function public.admin_set_claude_model(text) to authenticated;
