-- ---------------------------------------------------------------------------
-- 0160_pay_estimate_import_place.sql
--
-- 1. What a vacancy without a stated pay usually pays: the middle half of the
--    monthly pay of the same trade, in the region when it has enough
--    employers, else in the country. An estimate, always worded as one.
-- 2. An imported vacancy whose place the model left out gets its region from
--    the towns its own text names. Only when they agree on one region.
-- ---------------------------------------------------------------------------

create table public.pay_stats (
  trade      text not null,
  region     text not null default '',   -- '' = the whole country
  low        numeric not null,
  high       numeric not null,
  employers  int not null,
  primary key (trade, region)
);
alter table public.pay_stats enable row level security;
revoke all on public.pay_stats from public, anon, authenticated;

-- One employer counts once per trade and region, so a chain with fifty equal
-- adverts does not decide what the market pays. Trades whose pay is spread too
-- wide ("manager") say nothing useful and are left out.
create function public.refresh_pay_stats() returns int
language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_usd numeric := public._subscription_setting('usd_uzs', 12500);
  v_titles text[];
  v_n int;
begin
  perform pg_advisory_xact_lock(hashtext('refresh_pay_stats'));
  select array_agg(distinct title) into v_titles from public.jobs
   where status <> 'draft' and blocked_at is null and posted_at > now() - interval '90 days';
  delete from public.pay_stats where true;
  insert into public.pay_stats (trade, region, low, high, employers)
  with job as materialized (
    select tr.trade, coalesce(regexp_replace(j.region, '[ʻʼ‘’`]', '''', 'g'), '') as region,
           case when c.import_is_source then j.id else j.company_id end as employer,
           (coalesce(nullif(j.salary_min, 0), j.salary_max) + coalesce(nullif(j.salary_max, 0), j.salary_min)) / 2
             * case when j.currency = 'USD' then v_usd else 1 end as pay
      from public.jobs j
      join public._trades_of(v_titles) tr on tr.title = j.title and tr.trade is not null
      join public.companies c on c.id = j.company_id
     where j.status <> 'draft' and j.blocked_at is null and j.posted_at > now() - interval '90 days'
       and coalesce(j.salary_period, 'month') = 'month' and coalesce(j.currency, 'UZS') in ('UZS', 'USD')
       and coalesce(j.job_type, 'full_time') not in ('part_time', 'internship')
  ), one as (
    select trade, r.region, employer, percentile_cont(0.5) within group (order by pay) as pay
      from job cross join lateral (values (job.region), ('')) r(region)
     where pay between 1000000 and 100000000
     group by trade, r.region, employer
  ), q as (
    select trade, one.region,
           round(percentile_cont(0.25) within group (order by pay)::numeric, -5) as low,
           round(percentile_cont(0.75) within group (order by pay)::numeric, -5) as high,
           count(*)::int as employers
      from one group by trade, one.region
  )
  select trade, q.region, low, high, employers from q where employers >= 5 and high <= low * 2.5;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.refresh_pay_stats() from public, anon, authenticated;
grant execute on function public.refresh_pay_stats() to service_role;

-- Open vacancies that state no pay, up to 60 at a time.
create function public.job_pay_estimates(p_ids uuid[])
returns table (job_id uuid, low numeric, high numeric, employers int, local boolean)
language sql stable security definer set search_path = pg_catalog as $$
  with j as materialized (
    select j.id, j.title, coalesce(regexp_replace(j.region, '[ʻʼ‘’`]', '''', 'g'), '') as region
      from public.jobs j
     where j.id = any (p_ids[1:60]) and j.status = 'open' and j.blocked_at is null
       and coalesce(j.salary_min, 0) = 0 and coalesce(j.salary_max, 0) = 0
       and coalesce(j.salary_period, 'month') = 'month'
       and coalesce(j.job_type, 'full_time') not in ('part_time', 'internship')
  )
  select distinct on (j.id) j.id, s.low, s.high, s.employers, s.region <> ''
    from j
    join public._trades_of((select array_agg(title) from j)) tr on tr.title = j.title
    join public.pay_stats s on s.trade = tr.trade and s.region in (j.region, '')
   order by j.id, s.region = '';
$$;
revoke all on function public.job_pay_estimates(uuid[]) from public;
grant execute on function public.job_pay_estimates(uuid[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- The region an advert's own text names
-- ---------------------------------------------------------------------------
-- A word is a town as it stands or with an Uzbek case ending ("Namanganda",
-- "Chilonzordagi"); two words may be one place ("Mirzo Ulugʻbek"). Streets,
-- squares and banks carry town names too ("Navoiy koʻchasi", "Asaka bank"), so
-- those are skipped, and names that are ordinary words are not read at all.
create function public.uz_region_in_text(p_text text) returns text
language sql stable parallel safe set search_path = public as $$
  with w as materialized (
    select t.w, t.n, lead(t.w) over (order by t.n) as after, lag(t.w) over (order by t.n) as before
      from regexp_split_to_table(
             public.import_lower(translate(left(coalesce(p_text, ''), 6000), 'ʻʼ''‘’`ʹ´', '')),
             '[^a-zа-яёўқғҳ0-9]+') with ordinality as t(w, n)
     where t.w <> ''
  ), c as (
    select w.w as word from w
     where coalesce(w.after, '') !~ '^(kocha|koch|darvoza|bank|bozor|yoli|prospekt|shoh|metro|street|avenue|str$|кўча|улиц|ул$|дарвоза|банк|проспект|метро)'
       and coalesce(w.before, '') !~ '^(ul|ulitsa|ул|улица|улице|проспект|пр|metro|метро|bank|банк)$'
    union
    select w.w || w.after from w where w.after is not null
      and w.w ~ '^(mirzo|мирзо|yangi|янги|qorgon|shaxri|шахри)'
  ), hit as (
    select distinct p.region from c join public.uz_places p
        on p.key in (c.word, regexp_replace(c.word, '(dagi|dan|da|ga|ning|дагы|даги|дан|да|га|нинг|е)$', ''))
     where length(p.key) >= 5 and p.key not in ('navoiy', 'navoi', 'навоий', 'навои', 'asaka', 'асака', 'keles', 'келес')
  )
  select min(region) from hit having count(*) = 1;
$$;
revoke all on function public.uz_region_in_text(text) from public, anon, authenticated;

create function private.import_job_place() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
  new.region := public.uz_region_in_text(concat_ws(' ', new.title, new.description, new.requirements));
  if coalesce(new.city, '') = '' then new.city := new.region; end if;
  return new;
end $$;
revoke all on function private.import_job_place() from public, anon, authenticated;
-- "a" first: before the triggers that place the vacancy on the map.
create trigger a_import_job_place before insert on public.jobs
  for each row when (new.source_name is not null and new.region is null)
  execute function private.import_job_place();

-- Those already listed: their own text, then the post they came from.
with bare as materialized (
  select j.id, public.uz_region_in_text(concat_ws(' ', j.title, j.description, j.requirements)) as region
    from public.jobs j where j.source_name is not null and j.region is null and j.status = 'open'
), post as materialized (
  select p.job_ids[1] as id, min(p.raw_text) as raw_text from public.imported_posts p
   where cardinality(p.job_ids) = 1 and p.job_ids[1] in (select id from bare where region is null) group by 1
), r as (
  select bare.id, coalesce(bare.region, public.uz_region_in_text(post.raw_text)) as region
    from bare left join post using (id)
)
update public.jobs j set region = r.region, city = coalesce(nullif(j.city, ''), r.region)
  from r where r.id = j.id and r.region is not null;

select public.refresh_pay_stats();

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('yolla-pay-stats', '20 22 * * *', $job$ select public.refresh_pay_stats(); $job$);
  end if;
end $do$;
