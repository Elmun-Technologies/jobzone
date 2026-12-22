do $$
declare u uuid:=tests.user('vis@unit.test'); reviewer uuid:=tests.user('reviewvis@unit.test'); report jsonb;
begin
 update public.profiles set is_open_to_work=true where id=u;
 perform tests.login(u);
 update public.profiles set share_commute_area=true where id=u;
 perform tests.fails('select * from private.visibility_choices','permission denied');
 perform tests.fails('select public.discovery_review()','admin only');
 perform tests.login(reviewer,true);
 report:=public.discovery_review();
 assert (report->>'offers_unconfirmed')::int=1,report::text;
 assert (report->>'area_unconfirmed')::int=0;
 perform tests.login(u);
 update public.profiles set is_open_to_work=false,share_commute_area=false where id=u;
 update public.profiles set is_open_to_work=true where id=u;
 perform tests.login(reviewer,true);
 assert (public.discovery_review()->>'offers_unconfirmed')::int=0;
 perform tests.superuser();
 assert exists(select from private.visibility_choices where profile_id=u and purpose='area' and not enabled and self_changed);
 perform tests.anon();
 perform tests.fails('select public.discovery_review()','permission denied');
end $$;
