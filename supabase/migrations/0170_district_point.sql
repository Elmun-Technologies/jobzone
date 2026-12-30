-- A vacancy stands on the map in its own district.
--
-- An advert says "Toshkent, Chilonzor"; the lookup took the city and stopped,
-- so nearly every vacancy of the capital was pinned within two kilometres of
-- its centre (1 519 of 1 668 on 30 December 2026), and "work near my home"
-- was near nobody's home. The district now comes first, when it lies in the
-- same region as the city. A vacancy that names no district stays at the
-- town's centre, as before.

-- Spellings of the capital's districts seen in adverts.
insert into public.uz_places (key, region, lat, lng)
select s.key, p.region, p.lat, p.lng
  from (values ('yashnabod', 'yashnobod'), ('sirgali', 'sergeli'),
               ('shayhontohur', 'shayxontohur'), ('shayxantohur', 'shayxontohur'),
               ('shaykhantakhur', 'shayxontohur'), ('almazarskiy', 'olmazor'),
               ('mirabadskiy', 'mirobod'), ('мирабод', 'mirobod'),
               ('мирзоулугбекский', 'mirzoulugbek'), ('янгихаётский', 'yangihayot'),
               ('янгихаятский', 'yangihayot')) as s(key, same_as)
  join public.uz_places p on p.key = s.same_as
on conflict (key) do nothing;

create or replace function public.uz_place_lookup(p_city text, p_district text)
returns table (region text, lat double precision, lng double precision)
language sql
stable
set search_path = public
as $$
  with hit as (
    select c.n, p.key, p.region, p.lat, p.lng
      from (values (1, p_city), (2, split_part(regexp_replace(coalesce(p_city, ''), '[;,/(]', ',', 'g'), ',', 1)),
                   (3, p_district), (4, split_part(regexp_replace(coalesce(p_district, ''), '[;,/(]', ',', 'g'), ',', 1))
           ) as c(n, name)
      join public.uz_places p on p.key = public.uz_place_key(c.name)
     where c.name !~* '(viloyat|вилоят|област|obl\.)'
  ), town as (
    select h.region from hit h where h.n <= 2 order by h.n limit 1
  )
  select h.region, h.lat, h.lng
    from hit h
   -- "Chilonzor, Toshkent" with the two swapped: the capital is no district.
   order by (h.n >= 3 and h.region = (select t.region from town t)
             and h.key !~ '^(toshkent|tashkent|тошкент|ташкент)') desc nulls last, h.n
   limit 1;
$$;

-- It used to pass the two the other way round to get the district first.
create or replace function private.discovery_point(p_lat float8,p_lng float8,p_district text,p_city text,p_region text)
returns float8[] language plpgsql stable set search_path=pg_catalog as $$
declare pt record;
begin
 if p_lat between -90 and 90 and p_lng between -180 and 180 and (p_lat<>0 or p_lng<>0) then
   return array[p_lat,p_lng];
 end if;
 select * into pt from public.uz_place_lookup(p_city,p_district);
 if found and (p_region is null or p_region=pt.region or not (p_region=any(public.import_region_names()))) then
   return array[pt.lat,pt.lng];
 end if;
 -- A region by itself does not identify an employer address.
 return null;
end $$;

-- Those already listed. Only a point this database guessed from the town is
-- moved: one that an employer set differs from the guess and is kept.
create function private.move_to_district() returns integer
language plpgsql security definer set search_path = pg_catalog as $$
declare moved integer;
begin
  with guess as (
    select j.id, coalesce(j.import_fingerprint, j.id::text) as seed, new_pt.lat, new_pt.lng, j.lat as was_lat, j.lng as was_lng,
           town.lat as town_lat, town.lng as town_lng
      from public.jobs j
      cross join lateral public.uz_place_lookup(j.city, null) town
      cross join lateral public.uz_place_lookup(j.city, j.district) new_pt
     where j.source_name is not null and j.status in ('open', 'draft')
       and j.district is not null and j.lat is not null
       and new_pt.region = j.region
       and (new_pt.lat, new_pt.lng) is distinct from (town.lat, town.lng)
  )
  update public.jobs j
     set lat = g.lat + public.import_jitter(g.seed, 1),
         lng = g.lng + public.import_jitter(g.seed, 2)
    from guess g
   where j.id = g.id
     and abs(g.was_lat - g.town_lat - public.import_jitter(g.seed, 1)) < 1e-6
     and abs(g.was_lng - g.town_lng - public.import_jitter(g.seed, 2)) < 1e-6;
  get diagnostics moved = row_count;
  return moved;
end;
$$;
revoke all on function private.move_to_district() from public, anon, authenticated;

-- A corrected pin is no new text to review and no new post to send.
alter table public.jobs disable trigger zz_publication_review;
alter table public.jobs disable trigger trg_telegram_channel_dispatch;
do $$
begin
  perform set_config('app.importing', '1', true);
  perform private.move_to_district();
  -- No point of their own: the map's copy is worked out anew.
  update private.job_discovery d set map_lat = p.pt[1], map_lng = p.pt[2]
    from (select j.id, private.discovery_point(j.lat, j.lng, j.district, j.city, j.region) as pt
            from public.jobs j where j.status = 'open' and j.lat is null) p
   where d.job_id = p.id and p.pt is not null
     and (d.map_lat, d.map_lng) is distinct from (p.pt[1], p.pt[2]);
  perform set_config('app.importing', '', true);
end;
$$;
alter table public.jobs enable trigger zz_publication_review;
alter table public.jobs enable trigger trg_telegram_channel_dispatch;
