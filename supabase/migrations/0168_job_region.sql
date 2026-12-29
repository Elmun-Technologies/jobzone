-- An employer's vacancy always knows its region.
--
-- The website's post form sends the city from the map and never a region, so
-- every vacancy posted there had region = null: it reached the main and the
-- trade channel, but no region channel, and no region filter that reads the
-- column. The database now works the region out from the place, for any client.

-- The region of a place: a region's own name, the town it names, else the
-- nearest town of the point on the map (within 60 km).
create function private.region_of_place(p_city text, p_district text, p_lat float8, p_lng float8)
returns text language sql stable set search_path = pg_catalog as $$
  select coalesce(
    (select r from unnest(public.import_region_names()) r
      where public.import_lower(translate(r, '''', ''))
          = public.import_lower(btrim(translate(coalesce(p_city, ''), 'ʻʼ''‘’`ʹ´', '')))),
    (select l.region from public.uz_place_lookup(p_city, p_district) l),
    (select n.region from (
       select p.region, power((p.lat - p_lat) * 111, 2) + power((p.lng - p_lng) * 84, 2) as km2
         from public.uz_places p order by 2 limit 1) n
      where n.km2 <= 3600))
$$;
revoke all on function private.region_of_place(text, text, float8, float8) from public, anon, authenticated;

create function private.fill_job_region() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare v_region text;
begin
  if tg_op = 'UPDATE' and new.region is not null then
    -- A client that knows regions sends one with the new city; the website
    -- sends the city alone, and the old region (and district) would stay.
    if new.city is not distinct from old.city or new.region is distinct from old.region
       or new.district is distinct from old.district then
      return new;
    end if;
    v_region := private.region_of_place(new.city, null, new.lat, new.lng);
    if v_region is distinct from new.region then
      new.region := v_region;
      new.district := null;
    end if;
    return new;
  end if;
  new.region := private.region_of_place(new.city, new.district, new.lat, new.lng);
  return new;
end;
$$;
revoke all on function private.fill_job_region() from public, anon, authenticated;

-- "a" first: before the triggers that place and review the vacancy. Imported
-- ones have their own rule (0126, 0160).
create trigger a_job_region_insert before insert on public.jobs
  for each row when (new.source_name is null and nullif(btrim(new.region), '') is null)
  execute function private.fill_job_region();
create trigger a_job_region_update before update of city, district, region, lat, lng on public.jobs
  for each row when (new.source_name is null)
  execute function private.fill_job_region();

-- Those already posted. Their text does not change, so no second review of it;
-- the open ones are now owed to their region's channel, which posts them.
alter table public.jobs disable trigger zz_publication_review;
update public.jobs j set region = private.region_of_place(j.city, j.district, j.lat, j.lng)
 where j.source_name is null and nullif(btrim(j.region), '') is null
   and private.region_of_place(j.city, j.district, j.lat, j.lng) is not null;
alter table public.jobs enable trigger zz_publication_review;
