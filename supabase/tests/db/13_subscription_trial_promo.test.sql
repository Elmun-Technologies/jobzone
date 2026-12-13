-- Trial and promo codes (0114): a trial once per person, a code applied to
-- the order's price, counted when paid, refused when it does not fit.

do $$
declare
  company uuid := tests.employer('promo-boss@test.uz', 'Promo Ombor');
  boss uuid := tests.owner_of(company);
  fresh uuid := tests.user('fresh@test.uz');
  buyer uuid := tests.user('buyer@test.uz');
  other uuid := tests.user('other@test.uz');
  admin uuid := tests.user('promo-admin@test.uz');
  ends timestamptz;
  ord uuid;
  ord2 uuid;
  amount numeric;
  r record;
begin
  perform tests.superuser();
  update public.profiles set role = 'employer' where id = boss;

  -- ── Nobody but the admin writes or reads codes ───────────────────────────
  perform tests.anon();
  perform tests.fails($q$select 1 from public.promo_codes$q$, 'permission denied');
  perform tests.fails($q$select public.start_subscription_trial('seeker_start')$q$, 'permission denied');
  perform tests.fails($q$select public.check_promo_code('seeker_start', 'X')$q$, 'permission denied');
  perform tests.login(fresh);
  assert tests.count('select 1 from public.promo_codes') = 0, 'a user reads promo codes';
  perform tests.fails($q$insert into public.promo_codes (code, percent_off) values ('FREE', 99)$q$,
    'permission denied');
  perform tests.fails($q$select public.admin_upsert_promo_code('FREE', 99)$q$, 'admin only');
  perform tests.fails(format(
    $q$select public._promo_price(%L, 'seeker_start', 'X')$q$, fresh), 'permission denied');

  -- Switched off: no trial.
  perform tests.fails($q$select public.start_subscription_trial('seeker_start')$q$,
    'subscriptions_disabled');

  perform tests.superuser();
  update public.platform_settings
     set value = value || '{"enabled": true}'::jsonb
   where key = 'subscriptions';

  -- ── Trial ───────────────────────────────────────────────────────────────
  assert (select trial_days from public.subscription_plans where code = 'seeker_start') = 7,
    'seeker Start has no 7-day trial';
  perform tests.login(fresh);
  assert public.my_trial_available(), 'a new person cannot start a trial';
  perform tests.fails($q$select public.start_subscription_trial('seeker_plus')$q$, 'no_trial');
  perform tests.fails($q$select public.start_subscription_trial('employer_start')$q$, 'unknown_plan|no_trial|wrong_audience');
  ends := public.start_subscription_trial('seeker_start');
  assert ends = now() + interval '7 days', format('trial ends %s', ends);
  assert public.has_entitlement('early_access'), 'the trial gives nothing';
  assert (select source from public.subscriptions where user_id = fresh) = 'trial',
    'the trial period is not marked as a trial';
  assert not public.my_trial_available(), 'the trial is still offered after use';
  perform tests.fails($q$select public.start_subscription_trial('seeker_start')$q$, 'trial_used');

  -- Someone who already paid once gets no trial.
  perform tests.superuser();
  perform public._grant_subscription(other, 'seeker_plus', 'admin', null, 1);
  perform tests.login(other);
  perform tests.fails($q$select public.start_subscription_trial('seeker_start')$q$, 'trial_used');

  -- ── Promo codes: the admin makes them ───────────────────────────────────
  perform tests.login(admin, true);
  perform public.admin_upsert_promo_code(' yolla20 ', 20, p_audience => 'seeker', p_max_redemptions => 1);
  perform public.admin_upsert_promo_code('PLUSONLY', 50, p_plan_code => 'seeker_plus');
  perform public.admin_upsert_promo_code('OLD', 30, p_valid_until => now() - interval '1 minute');
  perform public.admin_upsert_promo_code('OFF', 30);
  perform public.admin_set_promo_active('off', false);
  perform tests.fails($q$select public.admin_upsert_promo_code('ALL', 100)$q$, 'check');
  perform tests.fails($q$select public.admin_upsert_promo_code('a b', 10)$q$, 'check');
  assert tests.count('select 1 from public.promo_codes') = 4, 'the admin does not see the codes';
  assert (select count(*) from public.admin_audit_log where action like 'subscription.promo%') = 5,
    'promo changes are not audited';
  perform public.admin_set_plan('seeker_plus', p_trial_days => 3);
  assert (select trial_days from public.subscription_plans where code = 'seeker_plus') = 3,
    'the admin cannot set trial days';
  perform tests.fails($q$select public.admin_set_plan('seeker_free', p_trial_days => 3)$q$, 'check');
  perform public.admin_set_plan('seeker_plus', p_trial_days => 0);

  -- ── Checking and applying a code ────────────────────────────────────────
  perform tests.login(buyer);
  select * into r from public.check_promo_code('seeker_start', 'yolla20');
  assert r.code = 'YOLLA20' and r.percent_off = 20 and r.list_price_uzs = 25000 and r.amount_uzs = 20000,
    format('check: %s', r);
  perform tests.fails($q$select public.check_promo_code('seeker_start', 'NOPE')$q$, 'promo_invalid');
  perform tests.fails($q$select public.check_promo_code('seeker_start', 'OFF')$q$, 'promo_invalid');
  perform tests.fails($q$select public.check_promo_code('seeker_start', 'OLD')$q$, 'promo_expired');
  perform tests.fails($q$select public.check_promo_code('seeker_start', 'PLUSONLY')$q$, 'promo_not_for_plan');
  select o.order_id, o.amount_uzs into ord, amount
    from public.create_subscription_order('seeker_start', 'YOLLA20') o;
  assert amount = 20000, format('the code did not lower the order: %s', amount);
  assert (select promo_code = 'YOLLA20' and list_price_uzs = 25000
            from public.subscription_orders where id = ord),
    'the order does not record its code';
  -- The same plan without the code is a different quote.
  select o.order_id, o.amount_uzs into ord2, amount from public.create_subscription_order('seeker_start') o;
  assert ord2 <> ord and amount = 25000, 'dropping the code kept the discount';
  select o.order_id into ord from public.create_subscription_order('seeker_start', 'yolla20') o;

  perform tests.superuser();
  perform set_config('role', 'service_role', true);
  assert (select g.amount_uzs from public.gateway_order(ord) g) = 20000,
    'the gateway would charge the full price';
  assert public.gateway_settle_order(ord, 'paid'), 'the discounted order did not settle';

  -- Used once by this person, and the one allowed use is gone for everyone.
  perform tests.login(buyer);
  perform tests.fails($q$select public.check_promo_code('seeker_plus', 'YOLLA20')$q$, 'promo_already_used');
  perform tests.login(fresh);
  perform tests.fails($q$select public.check_promo_code('seeker_plus', 'YOLLA20')$q$, 'promo_used_up');

  -- A seeker code does not work for an employer; the Hamyon takes a code.
  perform tests.login(boss);
  perform tests.fails($q$select public.buy_subscription('employer_start', 'YOLLA20')$q$, 'promo_not_for_plan|promo_used_up');
  perform tests.superuser();
  insert into public.promo_codes (code, percent_off, audience) values ('BIZ10', 10, 'employer');
  insert into public.wallet_transactions (company_id, kind, amount_uzs, status, completed_at)
  values (company, 'topup', 90000, 'completed', now());
  perform tests.login(boss);
  perform tests.fails($q$select public.buy_subscription('employer_start')$q$, 'insufficient_funds');
  ends := public.buy_subscription('employer_start', 'biz10');
  assert ends = now() + interval '30 days', 'the Hamyon purchase with a code did not open a period';
  assert (select sum(amount_uzs) from public.wallet_transactions
           where company_id = company and status = 'completed') = 0,
    'the Hamyon was not charged the discounted price';
  perform tests.fails($q$select public.buy_subscription('employer_start', 'BIZ10')$q$, 'promo_already_used');
end $$;
