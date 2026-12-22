do $$
declare a uuid:=tests.user('factor@unit.test'); u uuid:=tests.user('ordinary@unit.test');
begin
 perform tests.login(a,true);
 assert public.is_admin();
 perform set_config('request.jwt.claims', (auth.jwt()||'{"aal":"aal1"}')::text,true);
 assert not public.is_admin();
 perform tests.fails('select public.discovery_review()', 'admin only');
 perform tests.login(a,true);
 perform tests.superuser();
 update auth.users set raw_app_meta_data='{}' where id=a;
 assert not public.is_admin();
 perform tests.login(u);
 update public.profiles set is_open_to_work=false where id=u;
 update public.profiles set is_open_to_work=true where id=u;
 update public.profiles set is_open_to_work=false where id=u;
 perform tests.fails('select * from private.visibility_history','permission denied');
 perform tests.superuser();
 assert (select count(*)>=2 and bool_and(self_changed) from private.visibility_history where profile_id=u);
 delete from auth.users where id=u;
 assert not exists(select from private.visibility_history where profile_id=u);
end $$;
