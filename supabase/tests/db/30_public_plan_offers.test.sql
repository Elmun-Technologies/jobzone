-- 0129: no automatic exposure of existing promo codes, no public table read,
-- and personalized, deterministic offers at the actual checkout price.
do $$
declare
  manager uuid := tests.user('offers-manager@example.test');
  suspended uuid := tests.user('offers-suspended@example.test');
  buyer uuid := tests.user('offers-buyer@example.test');
  another uuid := tests.user('offers-another@example.test');
  deadline timestamptz := now() + interval '3 days';
  purchase uuid;
  offer record;
begin
  assert not has_function_privilege('anon', 'public.admin_set_promo_public(text,boolean)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'public.admin_set_promo_public(text,boolean)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'public.reset_promo_publication()', 'EXECUTE');
  assert has_function_privilege('anon', 'public.public_plan_offers()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'public.public_plan_offers()', 'EXECUTE');
  perform tests.login(manager, true);
  perform public.admin_upsert_promo_code('PRIVATE99', 99, p_valid_until => deadline);
  perform public.admin_upsert_promo_code('ALL10', 10, p_valid_until => deadline, p_note => 'internal');
  perform public.admin_upsert_promo_code('NOEND', 15);
  perform public.admin_upsert_promo_code('EXPIRED', 20, p_valid_until => now());
  perform public.admin_upsert_promo_code('PAUSED', 50, p_valid_until => deadline);
  perform public.admin_set_promo_active('PAUSED', false);
  assert not exists (select from public.promo_codes where is_public);

  -- Mutating via REST is disallowed even for an admin. The publication
  -- function requires both a valid admin claim and an active profile.
  perform tests.fails($q$update public.promo_codes set is_public = true$q$, 'permission denied');
  perform tests.fails($q$select public.admin_set_promo_public('NOEND', true)$q$, 'promo_expiry_required');
  perform tests.fails($q$select public.admin_set_promo_public('EXPIRED', true)$q$, 'promo_expiry_required');
  perform tests.fails($q$select public.admin_set_promo_public('PAUSED', true)$q$, 'promo_inactive');
  perform tests.fails($q$select public.admin_set_promo_public('ABSENT', true)$q$, 'promo not found');
  perform tests.fails($q$select public.admin_set_promo_public('ALL10', null)$q$, 'invalid_visibility');
  perform public.admin_set_promo_public(' all10 ', true);
  assert exists (select from public.admin_audit_log where actor_id = manager
    and action = 'subscription.promo_public' and target_type = 'promo_codes'
    and target_id = 'ALL10' and meta = '{"is_public": true}'::jsonb);
  perform public.admin_set_promo_public('ALL10', false);
  assert exists (select from public.admin_audit_log where actor_id = manager
    and action = 'subscription.promo_public' and target_id = 'ALL10'
    and meta = '{"is_public": false}'::jsonb);
  perform public.admin_set_promo_public('ALL10', true);
  perform public.admin_upsert_promo_code('ALL10', 10, p_valid_until => deadline, p_note => 'new note');
  assert (select is_public from public.promo_codes where code = 'ALL10');
  perform public.admin_upsert_promo_code('ALL10', 12, p_valid_until => deadline);
  assert not (select is_public from public.promo_codes where code = 'ALL10');
  perform public.admin_set_promo_public('ALL10', true);
  perform public.admin_upsert_promo_code('ALL10', 12, p_audience => 'employer', p_valid_until => deadline);
  assert not (select is_public from public.promo_codes where code = 'ALL10');
  perform public.admin_upsert_promo_code('ALL10', 10, p_valid_until => deadline);
  perform public.admin_set_promo_public('ALL10', true);
  perform public.admin_set_promo_active('ALL10', false);
  perform public.admin_set_promo_active('ALL10', true);
  assert not (select is_public from public.promo_codes where code = 'ALL10');
  perform public.admin_set_promo_public('ALL10', true);
  perform public.admin_upsert_promo_code('SEEK20', 20, 'seeker', p_valid_until => deadline);
  perform public.admin_set_promo_public('SEEK20', true);
  perform public.admin_upsert_promo_code('ONE50', 50, 'seeker', 'seeker_plus', 1, deadline);
  perform public.admin_set_promo_public('ONE50', true);
  perform public.admin_upsert_promo_code('ONE50', 50, 'seeker', 'seeker_pro', 1, deadline);
  assert not (select is_public from public.promo_codes where code = 'ONE50'), 'new scope remained public';
  perform public.admin_set_promo_public('ONE50', true);
  perform public.admin_upsert_promo_code('ONE50', 50, 'seeker', 'seeker_pro', 2, deadline);
  assert not (select is_public from public.promo_codes where code = 'ONE50'), 'new cap remained public';
  perform public.admin_set_promo_public('ONE50', true);
  perform public.admin_upsert_promo_code('ONE50', 50, 'seeker', 'seeker_pro', 2, deadline + interval '1 day');
  assert not (select is_public from public.promo_codes where code = 'ONE50'), 'new expiry remained public';
  perform public.admin_upsert_promo_code('ONE50', 50, 'seeker', 'seeker_plus', 1, deadline);
  perform public.admin_set_promo_public('ONE50', true);

  perform tests.anon();
  assert not exists (select from public.public_plan_offers()), 'subscriptions disabled';
  perform tests.fails('select * from public.promo_codes', 'permission denied');
  perform tests.fails($q$select public.admin_set_promo_public('PRIVATE99', true)$q$, 'permission denied');
  perform tests.login(buyer);
  perform tests.fails($q$select public.admin_set_promo_public('PRIVATE99', true)$q$, 'admin only');
  perform tests.fails($q$select public.admin_set_promo_public('ALL10', false)$q$, 'admin only');
  perform tests.fails($q$update public.promo_codes set is_public = true$q$, 'permission denied');
  assert not exists (select from public.promo_codes), 'user read the promo table';
  perform tests.login(manager, true);
  perform public.admin_set_profile_suspended(suspended, true);
  perform tests.login(suspended, true);
  perform tests.fails($q$select public.admin_set_promo_public('PRIVATE99', true)$q$, 'admin only');

  perform tests.superuser();
  update public.platform_settings set value = value || '{"enabled":true}'::jsonb
    where key = 'subscriptions';
  -- Simulate codes expiring in place and incomplete imports. These must
  -- never displace a valid public code or break the pricing page.
  insert into public.promo_codes (code, percent_off, is_active, is_public, valid_until, plan_code, audience)
    values ('STALE', 94, true, true, now() - interval '1 day', null, null),
           ('HIDDEN', 95, false, true, deadline, null, null),
           ('MISSINGDATE', 96, true, true, null, null, null),
           ('MISMATCH', 97, true, true, deadline, 'employer_pro', 'seeker');
  update public.subscription_plans set is_active = false where code = 'employer_business';
  update public.subscription_plans set price_uzs = 25001 where code = 'seeker_plus';

  perform tests.anon();
  assert (select count(*) = 5 and count(distinct plan_code) = 5 from public.public_plan_offers()),
    'offer missing, duplicate or free/inactive plan advertised';
  assert not exists (select from public.public_plan_offers()
    where plan_code in ('employer_business','seeker_free','employer_free')
       or code not in ('SEEK20','ALL10','ONE50'));
  assert (select code = 'ALL10' and percent_off = 10 and valid_until = deadline
    from public.public_plan_offers() where plan_code = 'employer_start');
  assert (select code = 'SEEK20' from public.public_plan_offers() where plan_code = 'seeker_start');
  select * into strict offer from public.public_plan_offers() where plan_code = 'seeker_plus';
  assert offer.code = 'ONE50' and offer.list_price = 25001 and offer.amount = 12501,
    'rounding does not match checkout';
  assert (select count(*) = 6 from jsonb_object_keys(to_jsonb(offer))), 'extra fields in public projection';

  perform tests.login(buyer);
  assert exists (select from public.check_promo_code(offer.plan_code, offer.code)
    where amount_uzs = offer.amount and list_price_uzs = offer.list_price);
  assert (select percent_off = 99 from public.check_promo_code('seeker_plus', 'PRIVATE99')),
    'private redemption was changed';
  select order_id into purchase from public.create_subscription_order('seeker_plus', 'ONE50');
  assert (select code = 'ONE50' from public.public_plan_offers() where plan_code = 'seeker_plus'),
    'unpaid intent consumed quota';
  perform tests.superuser();
  assert public.gateway_settle_order(purchase, 'paid');
  perform tests.anon();
  assert (select code = 'SEEK20' from public.public_plan_offers() where plan_code = 'seeker_plus'),
    'fallback after global max';
  perform tests.login(buyer);
  select order_id into purchase from public.create_subscription_order('seeker_start', 'SEEK20');
  perform tests.superuser();
  assert public.gateway_settle_order(purchase, 'paid');
  perform tests.login(buyer);
  assert (select code = 'ALL10' from public.public_plan_offers() where plan_code = 'seeker_plus'),
    'caller reused the same offer on another plan';
  perform tests.login(another);
  assert (select code = 'SEEK20' from public.public_plan_offers() where plan_code = 'seeker_plus'),
    'one caller hid the offer from another';

  -- For equal discounts, show the first to expire, then use the code as a
  -- stable tie-break. Unpublishing one must not affect any other code.
  perform tests.login(manager, true);
  perform public.admin_set_promo_public('STALE', false);
  assert not (select is_public from public.promo_codes where code = 'STALE'), 'expired revocation failed';
  perform public.admin_upsert_promo_code('EARLY', 20, 'seeker', p_valid_until => deadline - interval '1 day');
  perform public.admin_set_promo_public('EARLY', true);
  perform public.admin_upsert_promo_code('AHEAD', 20, 'seeker', p_valid_until => deadline - interval '1 day');
  perform public.admin_set_promo_public('AHEAD', true);
  assert (select code = 'AHEAD' from public.public_plan_offers() where plan_code = 'seeker_plus');
  perform public.admin_set_promo_public('AHEAD', false);
  assert (select code = 'EARLY' from public.public_plan_offers() where plan_code = 'seeker_plus');
end $$;
