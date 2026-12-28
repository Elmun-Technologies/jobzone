-- Integration keys (0111): an admin saves a key in the panel; nobody reads it
-- back; only the service role (the edge functions) gets the value.

do $$
declare
  admin uuid := tests.user('int-admin@test.uz');
  plain uuid := tests.user('int-plain@test.uz');
  v text;
  n int;
begin
  -- A signed-in user who is not an admin, and a visitor, can do nothing.
  perform tests.login(plain);
  perform tests.fails(
    $q$select public.admin_set_integration_secret('anthropic_api_key', 'sk-ant-api03-plain-user-key-000000')$q$,
    'admin only');
  perform tests.fails($q$select * from public.admin_integrations()$q$, 'admin only');
  perform tests.fails($q$select public.admin_clear_integration_secret('anthropic_api_key')$q$, 'admin only');
  perform tests.fails($q$select public.integration_secret('anthropic_api_key')$q$, 'permission denied');
  perform tests.fails($q$select * from private.integration_secrets$q$, 'permission denied');
  perform tests.anon();
  perform tests.fails(
    $q$select public.admin_set_integration_secret('anthropic_api_key', 'sk-ant-api03-visitor-key-00000000')$q$,
    'permission denied');
  perform tests.fails($q$select * from public.admin_integrations()$q$, 'permission denied');
  perform tests.fails($q$select public.integration_secret('anthropic_api_key')$q$, 'permission denied');

  -- The list names every known key, unset at first.
  perform tests.login(admin, admin => true);
  -- (0127 added more integrations; 26_integration_catalog covers them.)
  assert (select array_agg(name order by name) from public.admin_integrations())
         @> array['anthropic_api_key', 'telegram_bot_token'], 'the list of keys';
  assert (select bool_and(not is_set and ends_with is null and updated_at is null)
            from public.admin_integrations()), 'a key is set before anyone saved it';

  -- Junk is refused: an unknown name, an empty or short value, two keys or a
  -- sentence pasted at once.
  perform tests.fails(
    $q$select public.admin_set_integration_secret('stripe_key', 'sk-ant-api03-aaaaaaaaaaaaaaaaaaaa')$q$,
    'unknown integration');
  perform tests.fails($q$select public.admin_set_integration_secret(null, 'sk-ant-api03-aaaaaaaaaaaaaaaaaaaa')$q$,
    'unknown integration');
  perform tests.fails($q$select public.admin_set_integration_secret('anthropic_api_key', '   ')$q$, 'invalid key');
  perform tests.fails($q$select public.admin_set_integration_secret('anthropic_api_key', null)$q$, 'invalid key');
  perform tests.fails($q$select public.admin_set_integration_secret('anthropic_api_key', 'short')$q$, 'invalid key');
  perform tests.fails(
    $q$select public.admin_set_integration_secret('anthropic_api_key', 'sk-ant-api03-aaaaaaaaaa sk-ant-api03-bbbbbbbbbb')$q$,
    'invalid key');
  perform tests.fails(
    $q$select public.admin_set_integration_secret('anthropic_api_key', E'sk-ant-api03-aaaaaaaaaaaa\nsk-ant-api03-bbbbbbbbbbbb')$q$,
    'invalid key');

  -- Saving: surrounding spaces from a paste are dropped; the list shows the
  -- last four characters and who saved it, never the value.
  perform public.admin_set_integration_secret('anthropic_api_key', '  sk-ant-api03-first-key-0000000000001234  ');
  assert (select is_set and ends_with = '1234' and updated_at is not null
            from public.admin_integrations() where name = 'anthropic_api_key'),
    'a saved key is not listed as set';
  assert (select not is_set from public.admin_integrations() where name = 'telegram_bot_token'),
    'saving one key set another';
  assert not exists (
    select 1 from public.admin_integrations() i
     where to_jsonb(i)::text like '%first-key%'), 'the list leaks the value';

  -- The admin cannot read it back either: only the service role can.
  perform tests.fails($q$select public.integration_secret('anthropic_api_key')$q$, 'permission denied');
  perform tests.fails($q$select * from private.integration_secrets$q$, 'permission denied');
  perform tests.superuser();
  perform set_config('role', 'service_role', true);
  v := public.integration_secret('anthropic_api_key');
  assert v = 'sk-ant-api03-first-key-0000000000001234', format('the service role reads: %s', v);
  assert public.integration_secret('telegram_bot_token') is null, 'an unset key has a value';
  assert public.integration_secret('no_such_key') is null, 'an unknown key has a value';
  -- The service role cannot write through the admin RPC (no admin claim).
  perform tests.fails(
    $q$select public.admin_set_integration_secret('anthropic_api_key', 'sk-ant-api03-service-role-0000000')$q$,
    'admin only|permission denied');

  -- Replacing keeps one row; both saves are audited with the tail only.
  perform tests.login(admin, admin => true);
  perform public.admin_set_integration_secret('anthropic_api_key', 'sk-ant-api03-second-key-000000000005678');
  perform public.admin_set_integration_secret('telegram_bot_token', '123456789:AAEabcdefghijklmnopqrstuvwxyz012345');
  perform tests.superuser();
  assert (select count(*) from private.integration_secrets) = 2, 'a replaced key left two rows';
  assert (select value from private.integration_secrets where name = 'anthropic_api_key')
         = 'sk-ant-api03-second-key-000000000005678', 'the key was not replaced';
  assert (select updated_by from private.integration_secrets where name = 'telegram_bot_token') = admin,
    'who saved the key is not recorded';
  select count(*) into n from public.admin_audit_log
   where action = 'integration.set' and target_type = 'integration' and actor_id = admin;
  assert n = 3, format('audit rows for three saves: %s', n);
  assert (select meta->>'ends_with' from public.admin_audit_log
           where action = 'integration.set' and target_id = 'telegram_bot_token') = '2345',
    'the audit row lacks the tail';
  assert not exists (
    select 1 from public.admin_audit_log
     where action like 'integration.%'
       and (meta::text like '%second-key%' or meta::text like '%AAEabc%')), 'the audit log holds a key';

  -- Removing: the row goes, the list says unset, the removal is audited once.
  perform tests.login(admin, admin => true);
  perform public.admin_clear_integration_secret('anthropic_api_key');
  perform public.admin_clear_integration_secret('anthropic_api_key');
  perform tests.fails($q$select public.admin_clear_integration_secret('stripe_key')$q$, 'unknown integration');
  assert (select not is_set and ends_with is null
            from public.admin_integrations() where name = 'anthropic_api_key'), 'a removed key is still listed as set';
  assert (select is_set from public.admin_integrations() where name = 'telegram_bot_token'),
    'removing one key removed another';
  perform tests.superuser();
  assert (select count(*) from public.admin_audit_log where action = 'integration.clear') = 1,
    'a removal is audited once';
  perform set_config('role', 'service_role', true);
  assert public.integration_secret('anthropic_api_key') is null, 'a removed key still has a value';
  perform tests.superuser();

  -- The Claude models: one for the agents, one for the import, each its own
  -- choice among the known ones (0161).
  perform tests.login(plain);
  assert public.claude_model() = 'claude-opus-5-6', 'default model';
  assert public.claude_model('import') = 'claude-haiku-5-5', 'default import model';
  perform tests.fails($q$select public.admin_set_claude_model('claude-haiku-5-5')$q$, 'admin only');
  perform tests.anon();
  perform tests.fails($q$select public.claude_model()$q$, 'permission denied');
  perform tests.login(admin, admin => true);
  perform tests.fails($q$select public.admin_set_claude_model('gpt-5')$q$, 'unknown model');
  perform tests.fails($q$select public.admin_set_claude_model(null)$q$, 'unknown model');
  perform tests.fails($q$select public.admin_set_claude_model('claude-sonnet-5-6', 'other')$q$, 'unknown use');
  perform public.admin_set_claude_model('claude-sonnet-5-5');
  perform public.admin_set_claude_model('claude-sonnet-5-5');
  perform set_config('role', 'service_role', true);
  assert public.claude_model() = 'claude-sonnet-5-5', 'the chosen model is not in use';
  assert public.claude_model('import') = 'claude-haiku-5-5', 'the agents'' choice moved the import';
  perform tests.superuser();
  assert (select count(*) from public.admin_audit_log where action = 'integration.model') = 1,
    'a model change is audited once, a repeat not at all';
  assert (select meta->>'from' || '>' || (meta->>'to') from public.admin_audit_log
           where action = 'integration.model') = 'claude-opus-5-6>claude-sonnet-5-5', 'audit row';
  perform tests.login(admin, admin => true);
  perform public.admin_set_claude_model('claude-sonnet-5-6', 'import');
  assert public.claude_model('import') = 'claude-sonnet-5-6' and public.claude_model() = 'claude-sonnet-5-5',
    'the import''s choice is not its own';
  perform tests.superuser();
  -- A value written some other way that names no known model reads as the default.
  update public.platform_settings set value = '{"model":"claude-x"}' where key = 'claude_model';
  assert public.claude_model() = 'claude-opus-5-6', 'an unknown stored model is used';
end $$;
