-- 0127_integration_catalog.sql
-- Every third-party key and ID is entered in the admin panel's Integratsiyalar
-- page, not in the server's environment.
--
-- 0111 moved two keys there (the Claude API key, the Telegram bot token). The
-- rest still lived in env vars of the web app or the backend stack: the
-- Yandex Maps and Geocoder keys, the analytics counters (Yandex Metrika,
-- Google Analytics, Meta Pixel), the search engines' site-verification codes
-- (Google, Yandex, Bing), the GLM key of the web's AI writers, the Telegram
-- Gateway token that delivers sign-in codes and the Resend key that sends
-- mail. Changing one meant a redeploy; now every one of them is a row here.
--
-- * `integration_catalog()` is the single list: each entry's name, kind and
--   place on the page. `integration_names()` (0111) now reads from it, so a
--   new integration is one line in a new migration (plus its entry in the
--   web's catalog, `webapp/src/lib/admin/integrations.ts`).
-- * Two kinds. A *secret* (an API key or token) is never read back by anyone
--   but the service role, exactly as in 0111. A *public* value (a counter id,
--   a verification code, the browser-side Maps key) ends up in every page's
--   HTML anyway, so the admin sees it in full and `public_integrations()`
--   hands the saved ones to anyone, the web app's pages included.
-- * Each entry has its own format rule (`integration_value_problem`); the
--   two 0111 keys keep 0111's rule unchanged. A public value is injected
--   into HTML and scripts, so its rule is strict: digits, letters, '-' and
--   '_' only.
-- * The same table, `private.integration_secrets`, holds both kinds.

-- ---------------------------------------------------------------------------
-- The catalog.
-- ---------------------------------------------------------------------------
create or replace function public.integration_catalog()
returns table (name text, kind text, ord int)
language sql immutable as $$
  values
    ('anthropic_api_key',        'secret', 10),
    ('glm_api_key',              'secret', 20),
    ('telegram_bot_token',       'secret', 30),
    ('telegram_gateway_token',   'secret', 40),
    ('resend_api_key',           'secret', 50),
    ('yandex_maps_key',          'public', 60),
    ('yandex_geocoder_key',      'secret', 70),
    ('yandex_metrika_id',        'public', 80),
    ('google_analytics_id',      'public', 90),
    ('meta_pixel_id',            'public', 100),
    ('google_site_verification', 'public', 110),
    ('yandex_verification',      'public', 120),
    ('bing_verification',        'public', 130)
$$;
revoke all on function public.integration_catalog() from public;
grant execute on function public.integration_catalog() to anon, authenticated, service_role;

create or replace function public.integration_names()
returns text[] language sql immutable as $$
  select array_agg(c.name order by c.ord) from public.integration_catalog() c
$$;

create or replace function public.integration_kind(p_name text)
returns text language sql immutable as $$
  select c.kind from public.integration_catalog() c where c.name = p_name
$$;

-- Why a value cannot be this integration's; null when it can. The value is
-- expected trimmed.
create or replace function public.integration_value_problem(p_name text, p_value text)
returns text language sql immutable as $$
  select case
    when public.integration_kind(p_name) is null then 'unknown integration'
    when p_value is null then 'invalid key'
    -- A secret is one token (0111): no spaces or line breaks inside, and long
    -- enough to be one.
    when public.integration_kind(p_name) = 'secret' then
      case when p_value ~ '^[[:graph:]]+$' and length(p_value) between 20 and 400
           then null else 'invalid key' end
    when p_name = 'yandex_metrika_id' then
      case when p_value ~ '^[0-9]{5,12}$' then null else 'invalid key' end
    when p_name = 'google_analytics_id' then
      case when p_value ~ '^G-[A-Z0-9]{4,20}$' then null else 'invalid key' end
    when p_name = 'meta_pixel_id' then
      case when p_value ~ '^[0-9]{10,20}$' then null else 'invalid key' end
    when p_name = 'yandex_maps_key' then
      case when p_value ~ '^[A-Za-z0-9-]{20,64}$' then null else 'invalid key' end
    -- The three verification codes (Google, Yandex, Bing's msvalidate.01).
    else
      case when p_value ~ '^[A-Za-z0-9_-]{6,128}$' then null else 'invalid key' end
  end
$$;

-- ---------------------------------------------------------------------------
-- Admin: save / replace a value.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_integration_secret(
  p_name text, p_value text
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_value   text := btrim(coalesce(p_value, ''));
  v_kind    text := public.integration_kind(p_name);
  v_problem text;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if v_kind is null then raise exception 'unknown integration'; end if;
  v_problem := public.integration_value_problem(p_name, v_value);
  if v_problem is not null then raise exception '%', v_problem; end if;

  insert into private.integration_secrets (name, value, updated_at, updated_by)
    values (p_name, v_value, now(), auth.uid())
  on conflict (name) do update
    set value = excluded.value, updated_at = now(), updated_by = auth.uid();

  -- A public value is in every page's HTML anyway: the audit keeps it whole.
  -- A secret: its last four characters only.
  perform public.admin_audit(
    'integration.set', 'integration', p_name,
    case when v_kind = 'public'
         then jsonb_build_object('value', v_value)
         else jsonb_build_object('ends_with', right(v_value, 4)) end
  );
end;
$$;
revoke all on function public.admin_set_integration_secret(text, text) from public, anon;
grant execute on function public.admin_set_integration_secret(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin: the list. A secret's value never; a public value in full.
-- ---------------------------------------------------------------------------
drop function if exists public.admin_integrations();
create function public.admin_integrations()
returns table (
  name            text,
  kind            text,
  is_set          boolean,
  ends_with       text,
  public_value    text,
  updated_at      timestamptz,
  updated_by_name text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return query
    select c.name,
           c.kind,
           s.name is not null,
           case when s.name is not null then right(s.value, 4) end,
           case when c.kind = 'public' then s.value end,
           s.updated_at,
           p.full_name
      from public.integration_catalog() c
      left join private.integration_secrets s on s.name = c.name
      left join public.profiles p on p.id = s.updated_by
     order by c.ord;
end;
$$;
revoke all on function public.admin_integrations() from public, anon;
grant execute on function public.admin_integrations() to authenticated;

-- ---------------------------------------------------------------------------
-- Anyone: the saved public values, {name: value}. Never a secret.
-- ---------------------------------------------------------------------------
-- The web app reads this on the server (cached, see
-- webapp/src/lib/site-integrations.ts) and puts the values into its pages:
-- the analytics loaders, the verification meta tags, the Maps script.
create or replace function public.public_integrations()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(s.name, s.value), '{}'::jsonb)
    from private.integration_secrets s
    join public.integration_catalog() c on c.name = s.name
   where c.kind = 'public'
     and public.integration_value_problem(s.name, s.value) is null
$$;
revoke all on function public.public_integrations() from public;
grant execute on function public.public_integrations() to anon, authenticated, service_role;
