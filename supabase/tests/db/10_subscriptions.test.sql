-- Subscriptions (0109): the catalog, the purchase rails, and early access to
-- premium vacancies. Everything runs in one transaction, so now() stands
-- still: "49 hours ago" is made by moving a vacancy's posted_at.

do $$
declare
  company uuid := tests.employer('boss@test.uz', 'Koʻk Ombor');
  boss uuid := tests.owner_of(company);
  seeker uuid := tests.user('seeker@test.uz');
  payer uuid := tests.user('payer@test.uz');
  late uuid := tests.user('late@test.uz');
  admin uuid := tests.user('admin@test.uz');
  rich uuid := tests.job(company, 'Payvandchi');    -- 5–7 mln, posted now
  modest uuid := tests.job(company, 'Farrosh');     -- made 3–5 mln below
  old uuid := tests.job(company, 'Haydovchi');      -- 5–7 mln, posted 49 h ago
  quote uuid;
  ord uuid;
  ord2 uuid;
  ord3 uuid;
  amount numeric;
  sub uuid;
  ends timestamptz;
  r record;
begin
  perform tests.superuser();
  -- Both clients flip the role when the company is created; the helper only
  -- makes the company.
  update public.profiles set role = 'employer' where id = boss;
  update public.jobs set salary_min = 3000000, salary_max = 5000000 where id = modest;
  update public.jobs set posted_at = now() - interval '49 hours' where id = old;
  update public.jobs set contact_phone = '+998901112233', show_phone_on_listing = true
   where id in (rich, modest, old);
  assert (select posted_at from public.jobs where id = rich) is not null,
    'a published vacancy has no posted_at';

  -- ── The catalog is public; nobody but the admin RPC writes it ────────────
  perform tests.anon();
  assert tests.count('select 1 from public.subscription_plans') = 8, 'a guest cannot read the price list';
  perform tests.fails($q$update public.subscription_plans set price_uzs = 1$q$, 'permission denied');
  perform tests.fails($q$select public.my_subscription()$q$, 'permission denied');
  perform tests.fails($q$select public.create_subscription_order('seeker_start')$q$, 'permission denied');
  perform tests.login(seeker);
  perform tests.fails($q$update public.subscription_plans set price_uzs = 1$q$, 'permission denied');
  perform tests.fails(format(
    $q$insert into public.subscriptions (user_id, plan_code, ends_at, source)
       values (%L, 'seeker_pro', now() + interval '30 days', 'admin')$q$, seeker),
    'permission denied');
  perform tests.fails(format(
    $q$insert into public.subscription_orders (user_id, plan_code, amount_uzs, status)
       values (%L, 'seeker_pro', 1, 'paid')$q$, seeker),
    'permission denied');
  perform tests.fails(format(
    $q$select public._grant_subscription(%L, 'seeker_pro', 'admin')$q$, seeker),
    'permission denied');
  perform tests.fails(format(
    $q$select public.user_has_entitlement(%L, 'early_access')$q$, boss),
    'permission denied');
  perform tests.fails(format(
    $q$select public.gateway_settle_order(%L, 'paid')$q$, seeker), 'permission denied');

  -- ── Switched off (the default): nothing is gated, nothing is sold ────────
  assert public.has_entitlement('early_access'), 'a check failed while subscriptions are off';
  assert public.entitlement_limit('saved_searches') is null, 'a limit applied while subscriptions are off';
  select * into r from public.my_subscription();
  assert r.plan_code = 'seeker_free' and not r.enabled and r.ends_at is null,
    format('free plan card: %s', r);
  perform tests.fails($q$select public.create_subscription_order('seeker_start')$q$,
    'subscriptions_disabled');
  assert (select early_access_until is null and contact_phone is not null
            from public.job_feed where id = rich),
    'a vacancy is locked while subscriptions are off';
  insert into public.applications (job_id, applicant_id) values (rich, seeker);

  -- ── Switched on ─────────────────────────────────────────────────────────
  perform tests.superuser();
  delete from public.applications where job_id = rich and applicant_id = seeker;
  update public.platform_settings
     set value = value || '{"enabled": true}'::jsonb
   where key = 'subscriptions';

  perform tests.login(seeker);
  assert not public.has_entitlement('early_access'), 'the free plan has early access';
  assert public.entitlement_limit('saved_searches') = 2, 'the free saved-search limit is not 2';
  assert public.entitlement_limit('resume_broadcast') = 0, 'a missing limit is not 0';

  -- The feed: a 5–7 mln vacancy posted now is locked for 48 h and hides its
  -- phone; a 3–5 mln one and one posted 49 h ago are open.
  assert (select early_access_until = posted_at + interval '48 hours' and contact_phone is null
            from public.job_feed where id = rich),
    'a premium vacancy is not in early access';
  assert (select early_access_until is null and contact_phone is not null
            from public.job_feed where id = modest),
    'a vacancy up to 5 mln is locked';
  assert (select early_access_until is null and contact_phone is not null
            from public.job_feed where id = old),
    'a vacancy is still locked after 48 hours';
  perform tests.anon();
  assert (select early_access_until is not null and contact_phone is null
            from public.job_feed where id = rich),
    'a guest sees the phone of a vacancy in early access';
  perform tests.login(boss);
  assert (select contact_phone is not null from public.job_feed where id = rich),
    'the poster cannot see their own phone during early access';

  -- What counts as premium pay.
  assert public.job_early_access_until(now(), null, 500, 'USD', 'month', company) is not null,
    'a 500 USD vacancy is not premium';
  assert public.job_early_access_until(now(), 60000000, null, 'UZS', 'year', company) is null,
    '60 mln a year (5 mln a month) is premium';
  assert public.job_early_access_until(now(), 6000000, null, 'UZS', null, company) is not null,
    'pay with no period is not read as monthly';
  assert public.job_early_access_until(now(), 9000000, null, 'UZS', 'day', company) is null,
    'daily pay was compared with the monthly threshold';

  -- Applying: refused on the locked vacancy, fine on the other two.
  perform tests.login(seeker);
  perform tests.fails(format(
    $q$insert into public.applications (job_id, applicant_id) values (%L, %L)$q$, rich, seeker),
    'early_access_required');
  insert into public.applications (job_id, applicant_id) values (modest, seeker);
  insert into public.applications (job_id, applicant_id) values (old, seeker);

  -- ── Ordering a plan ─────────────────────────────────────────────────────
  perform tests.login(boss);
  perform tests.fails($q$select public.create_subscription_order('seeker_start')$q$, 'wrong_audience');
  perform tests.login(payer);
  perform tests.fails($q$select public.create_subscription_order('employer_start')$q$, 'wrong_audience');
  perform tests.fails($q$select public.create_subscription_order('seeker_free')$q$, 'unknown_plan');
  perform tests.fails($q$select public.create_subscription_order('nope')$q$, 'unknown_plan');
  perform tests.fails($q$select public.buy_subscription('seeker_start')$q$, 'wrong_audience');

  select o.order_id, o.amount_uzs into ord, amount from public.create_subscription_order('seeker_start') o;
  assert amount = 25000, format('Start costs %s', amount);
  assert (select o.order_id from public.create_subscription_order('seeker_start') o) = ord,
    'a second tap minted a second order';
  -- Changing their mind retires the first quote.
  select o.order_id, o.amount_uzs into ord2, amount from public.create_subscription_order('seeker_plus') o;
  assert ord2 <> ord and amount = 50000, 'Plus did not get its own order';
  assert (select status from public.subscription_orders where id = ord) = 'cancelled',
    'the abandoned order stayed payable';
  assert not public.has_entitlement('early_access'), 'an unpaid order gave the plan';
  -- Other people's orders are invisible.
  perform tests.login(seeker);
  assert tests.count('select 1 from public.subscription_orders') = 0, 'a stranger sees an order';

  -- ── The gateway settles it ──────────────────────────────────────────────
  perform tests.superuser();
  perform set_config('role', 'service_role', true);
  select * into r from public.gateway_order(ord2);
  assert r.kind = 'subscription' and r.amount_uzs = 50000 and r.status = 'pending'
     and r.owner_id = payer, format('gateway_order: %s', r);
  -- A gateway that collected less than the price cannot settle the order.
  insert into public.payment_transactions
    (provider, provider_txn_id, order_id, order_kind, amount_uzs, state)
  values ('click', 'short-1', ord2, 'subscription', 1000, 1);
  perform tests.fails(format(
    $q$select public.gateway_settle_order(%L, 'paid', 'short-1')$q$, ord2), 'amount_mismatch');
  assert not public.gateway_settle_order(ord, 'paid'), 'a cancelled order was settled';
  assert public.gateway_settle_order(ord2, 'paid'), 'the order did not settle';
  assert not public.gateway_settle_order(ord2, 'paid'), 'a replayed callback settled again';
  assert not public.gateway_settle_order(ord2, 'cancelled'), 'a paid order was cancelled';
  perform tests.superuser();
  assert (select count(*) = 1 and bool_and(plan_code = 'seeker_plus' and source = 'gateway'
            and starts_at = now() and ends_at = now() + interval '30 days')
            from public.subscriptions where user_id = payer),
    'paying did not open exactly one 30-day period';

  perform tests.login(payer);
  assert public.has_entitlement('early_access') and public.has_entitlement('resume_views'),
    'the paid plan gives nothing';
  assert not public.has_entitlement('fast_verification'), 'Plus has a Pro feature';
  assert public.entitlement_limit('saved_searches') is null, 'unlimited is not null';
  select * into r from public.my_subscription();
  assert r.plan_code = 'seeker_plus' and r.enabled and r.ends_at = now() + interval '30 days',
    format('plan card: %s', r);
  assert (select early_access_until is not null and contact_phone is not null
            from public.job_feed where id = rich),
    'a subscriber does not see the phone of a vacancy in early access';
  insert into public.applications (job_id, applicant_id) values (rich, payer);

  -- Renewing early queues the new period after the running one.
  select o.order_id into ord3 from public.create_subscription_order('seeker_plus') o;
  perform tests.superuser();
  perform set_config('role', 'service_role', true);
  assert public.gateway_settle_order(ord3, 'paid', 'txn-renew'), 'the renewal did not settle';
  perform tests.login(payer);
  assert (select m.ends_at from public.my_subscription() m) = now() + interval '60 days',
    'a renewal did not extend the plan';

  -- A refund takes back exactly the period it paid for.
  perform tests.superuser();
  perform set_config('role', 'service_role', true);
  assert not public.gateway_settle_order(ord3, 'refunded', 'someone-else'),
    'a refund with a foreign reference went through';
  assert public.gateway_settle_order(ord3, 'refunded', 'txn-renew'), 'the refund was refused';
  perform tests.login(payer);
  assert (select m.ends_at from public.my_subscription() m) = now() + interval '30 days',
    'the refunded period is still counted';
  assert public.has_entitlement('early_access'), 'the refund took the first period too';

  -- ── Paying from the Hamyon ──────────────────────────────────────────────
  perform tests.login(boss);
  perform tests.fails($q$select public.buy_subscription('employer_pro')$q$, 'insufficient_funds');
  assert public.entitlement_limit('candidate_contacts') = 3, 'the free employer limit is not 3';
  perform tests.superuser();
  insert into public.wallet_transactions (company_id, kind, amount_uzs, status, completed_at)
  values (company, 'bonus', 500000, 'completed', now());
  perform tests.login(boss);
  ends := public.buy_subscription('employer_pro');
  assert ends = now() + interval '30 days', format('Pro ends %s', ends);
  assert (select balance_uzs from public.wallet_balances where company_id = company) = 200000,
    'the plan was not charged to the wallet';
  assert public.has_entitlement('premium_employer'), 'Pro is not a premium employer';
  assert public.entitlement_limit('candidate_contacts') is null, 'Pro contacts are limited';
  assert (select m.plan_code from public.my_subscription() m) = 'employer_pro', 'plan card is not Pro';

  -- A Pro employer's vacancies are premium whatever they pay.
  perform tests.login(late);
  assert (select early_access_until is not null from public.job_feed where id = modest),
    'a premium employer''s vacancy is not in early access';
  perform tests.fails(format(
    $q$insert into public.applications (job_id, applicant_id) values (%L, %L)$q$, modest, late),
    'early_access_required');

  -- ── Admin ───────────────────────────────────────────────────────────────
  select o.order_id into quote from public.create_subscription_order('seeker_start') o;
  perform tests.fails($q$select public.admin_set_plan('seeker_start', 1)$q$, 'admin only');
  perform tests.fails(format(
    $q$select public.admin_grant_subscription(%L, 'seeker_pro', 30, 'me')$q$, late), 'admin only');

  perform tests.login(admin, admin => true);
  perform public.admin_set_plan('seeker_start', 30000);
  perform public.admin_set_plan('seeker_pro', p_is_active => false);
  perform public.admin_set_plan('seeker_free', p_entitlements => '{"saved_searches": 5}');
  perform tests.fails($q$select public.admin_set_plan('seeker_free', 1000)$q$);
  perform tests.fails($q$select public.admin_set_plan('seeker_free', p_is_active => false)$q$);
  perform tests.fails(format(
    $q$select public.admin_grant_subscription(%L, 'seeker_start', 7, ' ')$q$, late),
    'reason is required');
  perform tests.superuser();
  assert (select count(*) from public.admin_audit_log where action = 'subscription.set_plan') = 3,
    'plan edits were not audited';

  -- The new price applies to a new order; the old quote is retired with it.
  perform tests.login(late);
  select o.order_id, o.amount_uzs into ord, amount from public.create_subscription_order('seeker_start') o;
  assert ord <> quote and amount = 30000, 'the old price survived a price change';
  assert (select status from public.subscription_orders where id = quote) = 'cancelled',
    'the old quote stayed payable';
  perform tests.fails($q$select public.create_subscription_order('seeker_pro')$q$, 'unknown_plan');
  assert public.entitlement_limit('saved_searches') = 5, 'the free limit did not follow the admin';

  -- A granted trial works like a paid period and can be taken back.
  perform tests.login(admin, admin => true);
  sub := public.admin_grant_subscription(late, 'seeker_start', 7, 'Sinov davri');
  perform tests.login(late);
  assert (select m.plan_code = 'seeker_start' and m.ends_at = now() + interval '7 days'
            from public.my_subscription() m), 'the trial is not on the plan card';
  insert into public.applications (job_id, applicant_id) values (modest, late);
  perform tests.login(admin, admin => true);
  perform public.admin_revoke_subscription(sub, 'Xato berilgan');
  perform tests.fails(format(
    $q$select public.admin_revoke_subscription(%L, 'yana')$q$, sub), 'subscription not found');
  perform tests.login(late);
  assert not public.has_entitlement('early_access'), 'a revoked trial still works';
end $$;
