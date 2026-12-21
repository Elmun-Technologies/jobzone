-- Opt-in pilot. No money, phone numbers or invitee roster. A verified
-- seeker can participate only once, including with two simultaneous codes.
insert into public.platform_settings(key,value) values ('referral_slots','{"enabled":false}') on conflict do nothing;
create table public.referral_slots(
 profile_id uuid primary key references public.profiles on delete cascade,
 code uuid unique default gen_random_uuid(),
 earned_at timestamptz,
 check ((code is null)=(earned_at is not null))
);
alter table public.referral_slots enable row level security;
revoke all on public.referral_slots from public,anon,authenticated;

create function public.referral_status() returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object('earned',r.earned_at is not null,'code',r.code)
 from public.profiles p left join public.referral_slots r on r.profile_id=p.id
 where p.id=auth.uid() and p.role='job_seeker' and p.suspended_at is null
   and exists(select from auth.users u where u.id=p.id and u.phone_confirmed_at is not null and nullif(u.phone,'') is not null) and public.subscriptions_enabled()
   and exists(select from public.platform_settings where key='referral_slots' and value->'enabled'='true')
$$;
revoke all on function public.referral_status() from public,anon;
grant execute on function public.referral_status() to authenticated;

create function public.referral_action(p_action text,p_code uuid default null) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); other uuid;
begin
 if public.referral_status() is null then raise exception 'unavailable'; end if;
 if p_action='issue' then
   insert into public.referral_slots(profile_id)values(me) on conflict do nothing;
 elsif p_action='revoke' then
   delete from public.referral_slots where profile_id=me and earned_at is null;
 elsif p_action='redeem' then
   select s.profile_id into other from public.referral_slots s join public.profiles p on p.id=s.profile_id
    where s.code=p_code and p.id<>me and p.role='job_seeker' and p.suspended_at is null and exists(select from auth.users u where u.id=p.id and u.phone_confirmed_at is not null and nullif(u.phone,'') is not null);
   if other is null then raise exception 'unavailable'; end if;
   perform 1 from public.profiles where id in(me,other) order by id for update;
   update public.referral_slots set code=null,earned_at=now() where profile_id=other and code=p_code;
   if not found then raise exception 'unavailable'; end if;
   insert into public.referral_slots(profile_id,code,earned_at) values(me,null,now())
    on conflict(profile_id) do update set code=null,earned_at=now() where referral_slots.earned_at is null;
   if not found then raise exception 'unavailable'; end if;
 else raise exception 'unavailable'; end if;
end $$;
revoke all on function public.referral_action(text,uuid) from public,anon;
grant execute on function public.referral_action(text,uuid) to authenticated;

-- Keep existing bonuses when the pilot stops accepting codes. No effect on
-- unlimited plans or disabled subscriptions. Both quota and guard call this.
create or replace function public.user_entitlement_limit(p_user uuid, p_key text)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not public.subscriptions_enabled() then null
    else (
      select case
               when not (e.v ? p_key) then null
               when jsonb_typeof(e.v -> p_key) is distinct from 'number' then 0
               when (e.v ->> p_key)::numeric < 0 then null
               else (e.v ->> p_key)::numeric::int +
                 case when p_key='saved_searches' and exists(
                   select from public.referral_slots where profile_id=p_user and earned_at is not null
                 ) then 1 else 0 end
             end
        from (select (public._effective_plan(p_user)).entitlements as v) e
    )
  end;
$$;
