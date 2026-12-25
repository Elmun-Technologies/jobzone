-- ---------------------------------------------------------------------------
-- 0156_claim_search.sql
-- An owner finds their company whichever script the advert used.
--
-- Imported adverts spell one employer in Uzbek Latin, Uzbek Cyrillic and
-- Russian; find_claim_companies (0128) compared the letters as written, so
-- "diyor" did not find «ДИЁР» and nobody was offered that profile. It now also
-- compares the names in one script (fold_job_search). Only the suggestions
-- widen: `exact_match`, which blocks a second profile of the same name, and
-- who may take a profile are decided as before.
-- ---------------------------------------------------------------------------
create or replace function public.find_claim_companies(p_name text default null, p_company_id uuid default null)
returns table (id uuid, name text, slug text, headquarters text, website text,
               claimable boolean, exact_match boolean)
language sql stable security definer set search_path = pg_catalog, public as $$
  with needle as (
    select public.claim_name_key(left(p_name, 256)) as k,
           public.fold_job_search(public.claim_name_key(left(p_name, 256))) as f
  )
  select c.id, c.name, c.slug, c.headquarters, c.website,
         public.is_company_claimable(c.id),
         p_company_id is not null or public.claim_name_key(c.name) = n.k
    from public.companies c cross join needle n
   where auth.uid() is not null and c.import_key is not null
     and c.import_key not like 'source:%' and not c.import_is_source and c.blocked_at is null
     and public.claim_name_key(c.name) is not null
     and case when p_company_id is not null then c.id = p_company_id
              else public.claim_name_key(c.name) = n.k
                or (length(n.k) >= 3 and strpos(public.claim_name_key(c.name), n.k) > 0)
                or (length(n.f) >= 3 and strpos(public.fold_job_search(public.claim_name_key(c.name)), n.f) > 0) end
   order by 7 desc, 6 desc, length(c.name), c.name, c.id limit 10
$$;
