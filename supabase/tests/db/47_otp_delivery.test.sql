do $$
declare u uuid:=tests.user('otp-case@unit.test');
begin
 perform tests.login(u);
 perform tests.fails(format('select public.reserve_otp_delivery(%L)',u),'permission denied');
 perform tests.superuser();
 assert public.reserve_otp_delivery(u)='telegram';
 assert public.reserve_otp_delivery(u)='blocked';
 update private.otp_window set last_at=now()-interval '61 seconds' where subject=u;
 assert public.reserve_otp_delivery(u)='sms';
 update private.otp_window set last_at=now()-interval '6 minutes' where subject=u;
 assert public.reserve_otp_delivery(u)='telegram';
 update private.otp_window set attempts=5,last_at=now()-interval '2 minutes' where subject=u;
 assert public.reserve_otp_delivery(u)='blocked';
 update private.otp_window set started_at=now()-interval '61 minutes' where subject=u;
 assert public.reserve_otp_delivery(u)='telegram';
end $$;
