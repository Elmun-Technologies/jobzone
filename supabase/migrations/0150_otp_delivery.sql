-- Store no phone numbers, OTPs, delivery payloads or provider keys.
-- No FK: a Send SMS hook can run before the Auth signup transaction commits.
create table private.otp_window (
 subject uuid primary key,
 started_at timestamptz not null,
 last_at timestamptz not null,
 attempts smallint not null
);
alter table private.otp_window enable row level security;
revoke all on private.otp_window from public,anon,authenticated;
create index otp_window_age on private.otp_window(last_at);
create function public.reserve_otp_delivery(p_user uuid) returns text
language plpgsql security definer set search_path=pg_catalog as $$
declare w private.otp_window; t timestamptz:=clock_timestamp(); route text:='telegram';
begin
 if p_user is null then return 'blocked'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text, 15));
 delete from private.otp_window where last_at < t-interval '1 day';
 select * into w from private.otp_window where subject=p_user;
 if found then
   if w.last_at > t-interval '60 seconds' then return 'blocked'; end if;
   if w.started_at > t-interval '1 hour' then
     if w.attempts>=5 then return 'blocked'; end if;
     if w.last_at>t-interval '5 minutes' then route:='sms'; end if;
     update private.otp_window set last_at=t, attempts=attempts+1 where subject=p_user;
     return route;
   end if;
 end if;
 insert into private.otp_window values (p_user,t,t,1)
 on conflict(subject) do update set started_at=t,last_at=t,attempts=1;
 return route;
end $$;
revoke all on function public.reserve_otp_delivery(uuid) from public,anon,authenticated;
grant execute on function public.reserve_otp_delivery(uuid) to service_role;
