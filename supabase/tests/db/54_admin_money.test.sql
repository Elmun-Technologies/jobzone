-- 0157: any dates, money counted once, the calendar and the overview.
do $$
declare
  admin_uid uuid := tests.user('money-admin@test.uz');
  co uuid := tests.employer('money-co@test.uz', 'Pul Co');
  boss uuid := tests.owner_of(co);
  seeker uuid := tests.user('money-s@test.uz');
  v uuid := extensions.gen_random_uuid();
  today date := (now() at time zone 'Asia/Tashkent')::date;
  top uuid; sub uuid; r jsonb; f text; ms bigint;
begin
  perform tests.superuser();
  update public.profiles set role = 'employer' where id = boss;
  update public.profiles set role = 'job_seeker', full_name = 'S', phone = '+998901110000', headline = 'Kassir' where id = seeker;

  -- The source of a fresh account: first one stays, an old account gets none.
  perform public.log_site_visit(v, 'telegram', 'messenger', 't.me', null, 'kanal', 'home', null, 'mobile', 'uz');
  perform public.log_account_source(v, boss);
  update public.site_visits set source = 'google' where id = v;
  perform public.log_account_source(v, boss);
  update public.profiles set created_at = now() - interval '9 days' where id = seeker;
  perform public.log_account_source(v, seeker);
  assert (select source from public.account_sources where profile_id = boss) = 'telegram', 'first source';
  assert not exists (select 1 from public.account_sources where profile_id = seeker), 'an old account has no source';

  -- 100 000 topped up by Payme, 30 000 of it spent; a subscription by Click,
  -- refunded today; 50 000 entered by hand three days ago; a bonus.
  ms := (extract(epoch from now()) * 1000)::bigint;
  insert into public.wallet_transactions (company_id, kind, amount_uzs, status, completed_at) values (co, 'topup', 100000, 'completed', now()) returning id into top;
  insert into public.payment_transactions (provider, provider_txn_id, order_id, amount_uzs, state, create_time, perform_time, order_kind)
  values ('payme', 'p1', top, 100000, 2, ms, ms, 'topup');
  insert into public.wallet_transactions (company_id, kind, amount_uzs, status, completed_at) values
    (co, 'topup', 50000, 'completed', now() - interval '3 days'), (co, 'bonus', 7000, 'completed', now()),
    (co, 'spend', -30000, 'completed', now()), (co, 'topup', 999, 'pending', null);
  insert into public.promotion_orders (company_id, product_code, amount_uzs, status, paid_at) values (co, 'top_7', 30000, 'paid', now());
  insert into public.subscription_orders (user_id, plan_code, amount_uzs, status, paid_at)
  values (seeker, 'seeker_start', 25000, 'refunded', now() - interval '2 days') returning id into sub;
  insert into public.payment_transactions (provider, provider_txn_id, order_id, amount_uzs, state, create_time, perform_time, cancel_time, order_kind)
  values ('click', 'c1', sub, 25000, -2, ms, ms - 2 * 86400000::bigint, ms, 'subscription');

  foreach f in array array[format('public.admin_money(%L,%L)', today, today), format('public.admin_overview(%L,%L)', today, today),
                           format('public.admin_calendar(%L)', today), format('public.admin_log_export(''money'',%L,%L)', today, today)] loop
    perform tests.login(boss);
    perform tests.fails('select ' || f, 'admin only');
    perform tests.anon();
    perform tests.fails('select ' || f, 'permission denied');
  end loop;
  perform tests.login(boss);
  perform tests.fails('select * from public._money_lines()', 'permission denied');
  perform tests.fails('select * from public.account_sources', 'permission denied');

  perform tests.login(admin_uid, admin => true);
  r := public.admin_money(today - 6, today);
  assert r->'totals' @> '{"cash":150000,"refunds":25000,"payments":3,"payers":2,"used":30000,"bonus":7000,"balance":127000}', format('week %s', r->'totals');
  assert r->'services' @> '[{"service":"topup","cash":150000,"used":0},{"service":"promotion","cash":0,"used":30000},{"service":"subscription","cash":0}]', format('services %s', r->'services');
  assert r->'providers' @> '[{"label":"payme","n":100000},{"label":"manual","n":50000},{"label":"click","n":0}]', format('providers %s', r->'providers');
  assert r->'sources' @> '[{"source":"telegram","amount":150000,"payers":1},{"source":"","amount":0}]', format('sources %s', r->'sources');
  assert r #>> '{payers,0,name}' = 'Pul Co' and (r->>'total')::int = 5 and jsonb_array_length(r->'daily') = 7, 'rows';
  -- One day, against the day before it.
  r := public.admin_money(today, today);
  assert r->'totals' @> '{"cash":75000,"prev":0}', format('today %s', r->'totals');
  r := public.admin_money(today - 2, today - 2);
  assert r->'totals' @> '{"cash":25000,"prev":50000}', format('two days ago %s', r->'totals');
  perform tests.fails(format('select public.admin_money(%L,%L)', today, today - 1), 'bad_range');
  perform tests.fails(format('select public.admin_traffic(%L,%L)', today - 900, today), 'bad_range');

  r := public.admin_overview(today, today);
  assert (r #>> '{resumes,0}')::int >= 1 and (r #>> '{companies,0}')::int >= 1 and jsonb_typeof(r->'sectors') = 'array', format('overview %s', r);
  r := public.admin_calendar(today);
  assert (r -> -1 ->> 'd')::date = today and (r -> -1 ->> 'cash')::int = 75000
     and jsonb_array_length(r) = extract(day from today), format('calendar %s', r -> -1);
  assert jsonb_array_length(public.admin_calendar((today + interval '2 months')::date)) = 0, 'the future is empty';
  perform public.admin_log_export('money', today, today);
  perform tests.superuser();
  assert exists (select 1 from public.admin_audit_log where action = 'export' and target_id = 'money'), 'export audited';
end $$;
