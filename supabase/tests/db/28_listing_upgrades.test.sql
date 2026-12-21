-- The mobile upgrade picker uses the live catalog and the employer's wallet
-- or a new gateway order. An open job can already have a paid order.
do $$
declare
  company uuid := tests.employer('upgrade@test.uz');
  boss uuid := tests.owner_of(company);
  vacancy uuid := tests.job(company, 'Barista');
  price numeric;
  checkout uuid;
begin
  perform tests.superuser();
  update public.platform_settings set value = '{"required":true}'
   where key = 'listing_payment';
  insert into public.wallet_transactions (company_id, kind, amount_uzs, status, completed_at)
  values (company, 'bonus', 150000, 'completed', now());

  perform tests.login(boss);
  assert public.listing_payment_required();
  assert (select price_uzs from public.promotion_products
           where code = 'tier_brand' and is_active) = 79900;
  perform public.buy_promotion(vacancy, 'tier_brand');
  assert (select boost_kind from public.my_jobs where id = vacancy and status = 'open') = 'brand';
  assert (select balance_uzs from public.wallet_balances where company_id = company) = 70100;
  perform tests.fails(format(
    $q$select public.buy_promotion(%L, 'tier_brand')$q$, vacancy), 'not_an_upgrade');

  select order_id, amount_uzs into checkout, price
    from public.create_listing_order(vacancy, 'tier_premium');
  assert price = 99900;
  assert (select count(*) from public.promotion_orders
           where job_id = vacancy and status = 'paid') = 1;
  assert (select status from public.promotion_orders
           where id = checkout and job_id = vacancy and product_code = 'tier_premium') = 'pending';
  assert (select boost_kind from public.my_jobs where id = vacancy) = 'brand';

  perform tests.superuser();
  assert public.gateway_settle_order(checkout, 'paid', 'test-gateway');
  assert not public.gateway_settle_order(checkout, 'paid', 'test-gateway');
  perform tests.login(boss);
  assert (select status from public.promotion_orders
           where id = checkout and job_id = vacancy and product_code = 'tier_premium') = 'paid';
  assert (select boost_kind from public.my_jobs where id = vacancy and status = 'open') = 'premium';
  assert (select balance_uzs from public.wallet_balances where company_id = company) = 70100;
  perform tests.fails(format(
    $q$select public.create_listing_order(%L, 'tier_brand')$q$, vacancy), 'not_an_upgrade');
end $$;
