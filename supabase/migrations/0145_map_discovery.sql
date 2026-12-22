-- Maintain one search document and one optional map point per open listing.
-- Keep the feed's lat/lng untouched: city estimates cannot prove a commute.
create schema if not exists private;
create table private.job_discovery (
 job_id uuid primary key references public.jobs(id) on delete cascade,
 search_text text not null,
 title_key text not null, title_aliases text[] not null,
 map_lat float8,
 map_lng float8
);
alter table private.job_discovery enable row level security;
revoke all on private.job_discovery from public,anon,authenticated;

-- Only public lookup data and listing fields feed this projection.
create function private.discovery_point(p_lat float8,p_lng float8,p_district text,p_city text,p_region text)
returns float8[] language plpgsql stable set search_path=pg_catalog as $$
declare pt record;
begin
 if p_lat between -90 and 90 and p_lng between -180 and 180 and (p_lat<>0 or p_lng<>0) then
   return array[p_lat,p_lng];
 end if;
 select * into pt from public.uz_place_lookup(p_district,p_city);
 if found and (p_region is null or p_region=pt.region or not (p_region=any(public.import_region_names()))) then
   return array[pt.lat,pt.lng];
 end if;
 -- A region by itself does not identify an employer address.
 return null;
end $$;
revoke all on function private.discovery_point(float8,float8,text,text,text) from public,anon,authenticated;

create function private.sync_job_discovery() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare pt float8[];
begin
 if new.status<>'open' or new.blocked_at is not null then
   delete from private.job_discovery where job_id=new.id;
   return new;
 end if;
 pt:=private.discovery_point(new.lat,new.lng,new.district,new.city,new.region);
 insert into private.job_discovery(job_id,search_text,title_key,title_aliases,map_lat,map_lng)
 select new.id,public.job_document(new.title,c.name,k.name),public.fold_job_search(new.title),public.occupation_aliases(new.title),pt[1],pt[2]
 from public.companies c left join public.job_categories k on k.id=new.category_id
 where c.id=new.company_id
 on conflict(job_id) do update set search_text=excluded.search_text,title_key=excluded.title_key,title_aliases=excluded.title_aliases,map_lat=excluded.map_lat,map_lng=excluded.map_lng;
 return new;
end $$;
revoke all on function private.sync_job_discovery() from public,anon,authenticated;
create trigger sync_job_discovery after insert or update of title,company_id,category_id,status,blocked_at,lat,lng,district,city,region
on public.jobs for each row execute function private.sync_job_discovery();

create function private.sync_discovery_names() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 update private.job_discovery d set search_text=public.job_document(j.title,c.name,k.name)
 from public.jobs j join public.companies c on c.id=j.company_id left join public.job_categories k on k.id=j.category_id
 where d.job_id=j.id and (case when tg_table_name='companies' then j.company_id else j.category_id end)=new.id;
 return new;
end $$;
revoke all on function private.sync_discovery_names() from public,anon,authenticated;
create trigger sync_discovery_company after update of name on public.companies
 for each row when(old.name is distinct from new.name) execute function private.sync_discovery_names();
create trigger sync_discovery_category after update of name on public.job_categories
 for each row when(old.name is distinct from new.name) execute function private.sync_discovery_names();

with initial as materialized (
 select j.id,j.title,public.job_document(j.title,c.name,k.name) doc,
 private.discovery_point(j.lat,j.lng,j.district,j.city,j.region) pt
 from public.jobs j join public.companies c on c.id=j.company_id
 left join public.job_categories k on k.id=j.category_id
 where j.status='open' and j.blocked_at is null
)
insert into private.job_discovery select id,doc,public.fold_job_search(title),public.occupation_aliases(title),pt[1],pt[2] from initial;
create index discovery_words on private.job_discovery using gin(search_text extensions.gin_trgm_ops);
create index discovery_lat on private.job_discovery(map_lat) where map_lat is not null;
create index discovery_lng on private.job_discovery(map_lng) where map_lng is not null;

-- This read-only projection never returns an expired, hidden or closed row,
-- even when read directly. All other columns still come from job_feed under
-- the caller's RLS, including its existing redaction and entitlement checks.
create view public.open_discovery_keys as
 select d.* from private.job_discovery d
 join public.jobs j on j.id=d.job_id join public.companies c on c.id=j.company_id
 where j.status='open' and j.blocked_at is null and c.blocked_at is null
 and (j.expires_at is null or j.expires_at>now());
revoke all on public.open_discovery_keys from public,anon,authenticated;
grant select on public.open_discovery_keys to anon,authenticated,service_role;

create or replace view public.job_search_feed with (security_invoker=true) as
 select f.*,d.search_text from public.job_feed f
 join public.open_discovery_keys d on f.id=d.job_id where f.status='open';

create view public.job_map_feed with (security_invoker=true) as
 select f.*,d.search_text,d.map_lat,d.map_lng from public.job_feed f
 join public.open_discovery_keys d on f.id=d.job_id
 where f.status='open' and d.map_lat is not null and d.map_lng is not null;
revoke all on public.job_map_feed from public,anon,authenticated;
grant select on public.job_map_feed to anon,authenticated,service_role;
