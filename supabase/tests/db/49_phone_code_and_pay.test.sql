-- 0152: where a one-time code goes, and pay an advert gave no unit for.

do $$
declare
  answer jsonb;
  function_name text := 'public.send_sms_telegram(jsonb)';

begin
  insert into private.app_secrets(name, value) values ('telegram_gateway_token', 'test-token')
    on conflict (name) do update set value = excluded.value;

  -- Changing a number: the code goes to the new one.
  delete from net.http_request_queue;
  answer := public.send_sms_telegram(jsonb_build_object(
    'user', jsonb_build_object('phone', '998901112233', 'new_phone', '998907778899'),
    'sms', jsonb_build_object('otp', '123456', 'phone', '998907778899')));
  assert answer = '{}'::jsonb, format('change refused: %s', answer);
  assert (select array_agg(body->>'phone_number') from net.http_request_queue) = array['+998907778899'],
    'the code did not go to the new number';

  -- Adding a first number to an email account.
  delete from net.http_request_queue;
  answer := public.send_sms_telegram(jsonb_build_object(
    'user', jsonb_build_object('phone', '', 'new_phone', '998907778899'),
    'sms', jsonb_build_object('otp', '123456', 'phone', '998907778899')));
  assert answer = '{}'::jsonb
     and (select body->>'phone_number' from net.http_request_queue) = '+998907778899', 'first number';

  -- An ordinary sign-in, also from a server that does not name the number.
  delete from net.http_request_queue;
  answer := public.send_sms_telegram(jsonb_build_object(
    'user', jsonb_build_object('phone', '998901112233'), 'sms', jsonb_build_object('otp', '123456')));
  assert answer = '{}'::jsonb
     and (select body->>'phone_number' from net.http_request_queue) = '+998901112233', 'sign-in';

  -- Unclear which number is meant: nothing is sent.
  delete from net.http_request_queue;
  answer := public.send_sms_telegram(jsonb_build_object(
    'user', jsonb_build_object('phone', '998901112233', 'new_phone', '998907778899'),
    'sms', jsonb_build_object('otp', '123456')));
  assert answer->'error'->>'http_code' = '400' and not exists (select 1 from net.http_request_queue),
    'a code was sent to a guessed number';

  assert not has_function_privilege('anon', function_name, 'execute')
     and not has_function_privilege('authenticated', function_name, 'execute'), 'clients can send codes';
end $$;

do $$
declare
  admin_uid uuid := tests.user('admin-pay@test.uz');
  src uuid;
  p uuid;
  j uuid;
  r record;
begin
  perform tests.login(admin_uid, admin => true);
  src := public.admin_upsert_import_source(null, 'telegram', 'maosh_kanal', 'Maosh kanal');
  perform tests.superuser();

  for r in select * from (values
    ('Recruiter',  '500',     '1000',    'UZS', 'month', null::numeric, null::numeric),
    ('Sotuvchi',   '4000000', null,      'UZS', 'month', 4000000,       null),
    ('Dispatcher', '500',     '1000',    'USD', 'month', 500,           1000),
    ('Tarjimon',   '20000',   null,      'UZS', 'hour',  20000,         null)
  ) v(title, lo, hi, cur, per, want_min, want_max) loop
    insert into public.imported_posts (source_id, external_id, text_hash, raw_text)
      values (src, r.title, md5(r.title), r.title || ' kerak') returning id into p;
    j := public.import_vacancy(p, jsonb_build_object('title', r.title, 'company_name', r.title || ' MCHJ',
      'salary_min', r.lo, 'salary_max', r.hi, 'currency', r.cur, 'salary_period', r.per,
      'contact_phone', '+99890' || (1000000 + length(r.title))::text, 'city', 'Toshkent'));
    assert j is not null, format('%s not imported', r.title);
    assert (select status = 'open' and salary_min is not distinct from r.want_min
               and salary_max is not distinct from r.want_max from public.jobs where id = j),
      format('%s: %s', r.title, (select format('%s - %s %s', salary_min, salary_max, status) from public.jobs where id = j));
  end loop;
end $$;
