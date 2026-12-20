-- Integration catalog (0127): every key and ID lives in the admin panel. A
-- secret is never read back; a public value is shown to the admin in full and
-- handed to anyone through public_integrations().

do $$
declare
  admin uuid := tests.user('cat-admin@test.uz');
  plain uuid := tests.user('cat-plain@test.uz');
  j jsonb;
  v text;
begin
  -- One list, in page order; integration_names() reads the same list.
  assert (select array_agg(name order by ord) from public.integration_catalog())
         = public.integration_names(), 'integration_names() follows the catalog';
  assert (select count(*) from public.integration_catalog()) = 13, 'thirteen integrations';
  assert (select array_agg(name order by name) from public.integration_catalog() where kind = 'secret')
         = array['anthropic_api_key', 'glm_api_key', 'resend_api_key', 'telegram_bot_token',
                 'telegram_gateway_token', 'yandex_geocoder_key'], 'the secrets';
  assert (select array_agg(name order by name) from public.integration_catalog() where kind = 'public')
         = array['bing_verification', 'google_analytics_id', 'google_site_verification',
                 'meta_pixel_id', 'yandex_maps_key', 'yandex_metrika_id', 'yandex_verification'],
         'the public values';

  -- Nobody but an admin writes; a visitor or a plain user cannot list.
  perform tests.login(plain);
  perform tests.fails($q$select public.admin_set_integration_secret('yandex_metrika_id', '12345678')$q$,
    'admin only');
  perform tests.fails($q$select public.admin_set_integration_secret('resend_api_key', 're_aaaaaaaaaaaaaaaaaaaaaaaa')$q$,
    'admin only');
  perform tests.fails($q$select public.admin_clear_integration_secret('yandex_metrika_id')$q$, 'admin only');
  perform tests.fails($q$select * from public.admin_integrations()$q$, 'admin only');
  perform tests.fails($q$select public.integration_secret('glm_api_key')$q$, 'permission denied');
  perform tests.anon();
  perform tests.fails($q$select public.admin_set_integration_secret('yandex_metrika_id', '12345678')$q$,
    'permission denied');
  perform tests.fails($q$select * from public.admin_integrations()$q$, 'permission denied');
  assert public.public_integrations() = '{}'::jsonb, 'nothing saved, nothing public';

  -- Each kind has its own format rule.
  perform tests.login(admin, admin => true);
  perform tests.fails($q$select public.admin_set_integration_secret('amocrm_key', 'aaaaaaaaaaaaaaaaaaaaaaaa')$q$,
    'unknown integration');
  perform tests.fails($q$select public.admin_set_integration_secret('yandex_metrika_id', 'ym-1234')$q$, 'invalid key');
  perform tests.fails($q$select public.admin_set_integration_secret('yandex_metrika_id', '1234')$q$, 'invalid key');
  perform tests.fails($q$select public.admin_set_integration_secret('google_analytics_id', 'UA-12345-1')$q$, 'invalid key');
  perform tests.fails($q$select public.admin_set_integration_secret('google_analytics_id', 'g-abcd1234')$q$, 'invalid key');
  perform tests.fails($q$select public.admin_set_integration_secret('meta_pixel_id', '12345')$q$, 'invalid key');
  perform tests.fails($q$select public.admin_set_integration_secret('meta_pixel_id', '1234567890abc')$q$, 'invalid key');
  perform tests.fails($q$select public.admin_set_integration_secret('yandex_maps_key', 'short-key')$q$, 'invalid key');
  perform tests.fails(
    $q$select public.admin_set_integration_secret('yandex_maps_key', 'aaaaaaaa-bbbb-cccc-dddd-eeee"><script>')$q$,
    'invalid key');
  -- A whole meta tag pasted instead of its content, and markup, are refused.
  perform tests.fails(
    $q$select public.admin_set_integration_secret('google_site_verification',
         '<meta name="google-site-verification" content="abc123def456" />')$q$, 'invalid key');
  perform tests.fails($q$select public.admin_set_integration_secret('bing_verification', 'abc')$q$, 'invalid key');
  perform tests.fails($q$select public.admin_set_integration_secret('yandex_verification', 'abc def ghi')$q$, 'invalid key');
  -- Secrets keep 0111's rule.
  perform tests.fails($q$select public.admin_set_integration_secret('glm_api_key', 'short')$q$, 'invalid key');
  perform tests.fails(
    $q$select public.admin_set_integration_secret('resend_api_key', 're_aaaaaaaaaaaa re_bbbbbbbbbbbbbb')$q$, 'invalid key');

  -- Saving, with the spaces of a paste dropped.
  perform public.admin_set_integration_secret('yandex_metrika_id', ' 98765432 ');
  perform public.admin_set_integration_secret('google_analytics_id', 'G-ABCD1234XY');
  perform public.admin_set_integration_secret('meta_pixel_id', '123456789012345');
  perform public.admin_set_integration_secret('yandex_maps_key', '0a1b2c3d-4e5f-6789-abcd-ef0123456789');
  perform public.admin_set_integration_secret('google_site_verification', 'AbC-dEf_123456789');
  perform public.admin_set_integration_secret('yandex_verification', '5e3f2a1b0c9d8e7f');
  perform public.admin_set_integration_secret('bing_verification', '0A1B2C3D4E5F60718293A4B5C6D7E8F9');
  perform public.admin_set_integration_secret('glm_api_key', 'glm-secret-0000000000.abcdefghijWXYZ');
  perform public.admin_set_integration_secret('resend_api_key', 're_secret_00000000000000000009876');
  perform public.admin_set_integration_secret('yandex_geocoder_key', 'aaaaaaaa-bbbb-cccc-dddd-geocoder5555');

  -- The admin's list: a public value in full, a secret as its tail only.
  assert (select kind = 'public' and is_set and public_value = '98765432'
            from public.admin_integrations() where name = 'yandex_metrika_id'), 'metrika in the list';
  assert (select kind = 'secret' and is_set and public_value is null and ends_with = 'WXYZ'
            from public.admin_integrations() where name = 'glm_api_key'), 'glm in the list';
  assert (select public_value is null and ends_with = '5555'
            from public.admin_integrations() where name = 'yandex_geocoder_key'), 'geocoder in the list';
  assert (select not is_set and public_value is null
            from public.admin_integrations() where name = 'telegram_gateway_token'), 'gateway unset';
  assert not exists (
    select 1 from public.admin_integrations() i
     where to_jsonb(i)::text like '%glm-secret%' or to_jsonb(i)::text like '%re_secret%'
        or to_jsonb(i)::text like '%geocoder5555%'), 'the list leaks a secret';

  -- Anyone reads the saved public values, and never a secret.
  perform tests.anon();
  j := public.public_integrations();
  assert j = jsonb_build_object(
    'yandex_metrika_id', '98765432',
    'google_analytics_id', 'G-ABCD1234XY',
    'meta_pixel_id', '123456789012345',
    'yandex_maps_key', '0a1b2c3d-4e5f-6789-abcd-ef0123456789',
    'google_site_verification', 'AbC-dEf_123456789',
    'yandex_verification', '5e3f2a1b0c9d8e7f',
    'bing_verification', '0A1B2C3D4E5F60718293A4B5C6D7E8F9'), format('public values: %s', j);
  assert j::text not like '%secret%' and j::text not like '%geocoder%', 'a secret is public';
  perform tests.fails($q$select public.integration_secret('yandex_metrika_id')$q$, 'permission denied');
  perform tests.login(plain);
  assert public.public_integrations() ? 'yandex_maps_key', 'a signed-in user reads the public values';
  assert not (public.public_integrations() ? 'glm_api_key'), 'a signed-in user reads a secret';

  -- A row written some other way that breaks the rule is not handed out.
  perform tests.superuser();
  update private.integration_secrets set value = '"><script>' where name = 'meta_pixel_id';
  perform tests.anon();
  assert not (public.public_integrations() ? 'meta_pixel_id'), 'a malformed public value is served';

  -- Only the service role reads a secret's value.
  perform tests.superuser();
  perform set_config('role', 'service_role', true);
  v := public.integration_secret('resend_api_key');
  assert v = 're_secret_00000000000000000009876', format('the service role reads: %s', v);
  perform tests.superuser();

  -- The audit: a public value whole, a secret by its tail.
  assert (select meta->>'value' from public.admin_audit_log
           where action = 'integration.set' and target_id = 'yandex_metrika_id') = '98765432',
    'the audit row of a public value';
  assert (select meta->>'ends_with' from public.admin_audit_log
           where action = 'integration.set' and target_id = 'resend_api_key') = '9876',
    'the audit row of a secret';
  assert not exists (
    select 1 from public.admin_audit_log
     where action like 'integration.%'
       and (meta::text like '%glm-secret%' or meta::text like '%re_secret%')), 'the audit log holds a secret';

  -- Removing a public value takes it off the public list.
  perform tests.login(admin, admin => true);
  perform public.admin_clear_integration_secret('bing_verification');
  perform tests.anon();
  assert not (public.public_integrations() ? 'bing_verification'), 'a removed value is still public';
end $$;
