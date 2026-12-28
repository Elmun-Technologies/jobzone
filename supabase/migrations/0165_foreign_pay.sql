-- ---------------------------------------------------------------------------
-- 0165_foreign_pay.sql
--
-- "Oylik maosh 1 300 yevro" was listed as "$1 300", and "до 280 000 ₽" as
-- so'm. A vacancy is listed in so'm or dollars only, so pay quoted in euros,
-- roubles, tenge or pounds is an unknown pay, which is not listed (0162).
-- New adverts are stopped in the import function (quotedInForeignMoney in
-- _shared/job-import.ts); this closes the listed ones by the same rule: the
-- vacancy's own figure stands next to a foreign unit in the advert, and
-- nowhere next to so'm or dollars. 0163 already closed most of those that were
-- filed as so'm. Only imported vacancies.
--
-- Undo: as in 0162 (the ids are in private.no_pay_closed).
-- ---------------------------------------------------------------------------

create function private.close_foreign_pay() returns int
language plpgsql set search_path = pg_catalog as $$
declare
  v_closed int;
  c_foreign constant text := '[€₽₸£]|((eur|euro|yevro|evro|евро)(dan|gacha|lik)?|rub)([^a-zа-яё]|$)|rubl|руб|tenge|тенге';
  c_listed  constant text := 'so''?m|sum|с[уў]м|uzs|usd|\$';
begin
  -- An imported vacancy takes no applications, so closing one tells nobody.
  with advert as (
    select j.id, f.figure,
           regexp_replace(public.import_lower(translate(
             concat_ws(' ', j.title, j.description, j.requirements, o.raw), 'ʻʼ‘’`', '''''''''''')), '\s+', ' ', 'g') as body
      from public.jobs j
      -- 0163 may have turned "€200" into 200 000 so'm a day.
      left join private.daily_pay_fixed d on d.job_id = j.id
      cross join lateral (
        select '(' || string_agg(replace(to_char(a, 'FM999,999,999,999'), ',', '[ .,]?'), '|') || ')' as figure
          from unnest(array[j.salary_min, j.salary_max, d.salary_min, d.salary_max]) a
         where a > 0 and a = trunc(a)) f
      -- The advert itself, when it describes this vacancy alone.
      left join lateral (
        select string_agg(i.raw_text, ' ') as raw from public.imported_posts i
         where i.job_ids = array[j.id]) o on true
     where j.source_name is not null and j.status = 'open' and f.figure is not null
  ), shut as (
    update public.jobs j set status = 'closed'
      from advert a
     where j.id = a.id
       and (a.body ~ ('(^|[^0-9.,])' || a.figure || ' *(' || c_foreign || ')')
         or a.body ~ ('([€₽₸£]|(^|[^a-zа-яё])(eur|euro|yevro|evro|евро|rub|руб)) *' || a.figure || '([^0-9]|$)'))
       and a.body !~ ('(^|[^0-9.,])' || a.figure || ' *(' || c_listed || ')')
       and a.body !~ ('(\$|usd|uzs) *' || a.figure || '([^0-9]|$)')
    returning j.id
  )
  insert into private.no_pay_closed (job_id) select id from shut
  on conflict (job_id) do update set closed_at = excluded.closed_at;
  get diagnostics v_closed = row_count;
  return v_closed;
end $$;
revoke all on function private.close_foreign_pay() from public, anon, authenticated;

select private.close_foreign_pay();
