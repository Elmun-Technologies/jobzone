-- ---------------------------------------------------------------------------
-- 0158_admin_market.sql
-- The labour market by trade: how many vacancies are open, how many people
-- look for that work, what it pays and how much interest one vacancy gets.
--
-- A trade is read from the words of the title (Uzbek, Russian or English),
-- not from the category: a category holds a cook and a waiter together. What
-- no trade matches is still counted, under its category, and its titles are
-- listed so the dictionary can grow: the rows always add up to every vacancy.
-- ---------------------------------------------------------------------------

-- The dictionary. The first line that matches wins, so the exact trades stand
-- before the general words (a "sales manager" is sales, not "manager"). A stem
-- of up to three letters must be the whole word.
create function public._trade_stems() returns table (ord int, trade text, stem text)
language sql immutable parallel safe set search_path = pg_catalog as $$
  select d.ord, d.trade, public.fold_job_search(s) from (values
    (1, 'Maxsus texnika haydovchisi', 'ekskavator экскаватор traktor трактор kranov кранов avtokran автокран buldozer бульдозер погрузчик'),
    (2, 'Haydovchi', 'haydovchi xaydovchi haydovci хайдовчи водител driver шофер taksi такси'),
    (3, 'Kuryer', 'kuryer kurer курьер courier доставщик yetkazib'),
    (4, 'Oshpaz', 'oshpaz oshpoz oshpas ошпаз повар povar cook chef shef шеф sushi суши pitsa пицц somsa kabob shashlik шашлы'),
    (5, 'Qandolatchi', 'qandolat кондитер'),
    (6, 'Nonvoy', 'nonvoy novvoy пекар baker tandir'),
    (7, 'Qassob', 'qassob мясник'),
    (8, 'Barista va barmen', 'barista бариста barmen бармен bartender'),
    (9, 'Ofitsiant', 'ofitsiant afitsiant официант waiter waitress xostes хостес hostess'),
    (10, 'Idish yuvuvchi', 'idish посудомой'),
    (11, 'Kassir', 'kassir kasir кассир cashier'),
    (12, 'Merchandayzer', 'merchand мерчанд мерченд'),
    (13, 'Sotuvchi', 'sotuvchi sotuvci сотувчи продавец продавц продавщ seller salesperson'),
    (14, 'Sotuv menejeri va savdo vakili', 'sotuv savdo сотув савдо продаж sales торгов torgov'),
    (15, 'Marketolog va SMM', 'marketolog marketing маркет smm смм targetolog таргет kopirayter копирайт mobilograf мобилограф'),
    (16, 'Call-markaz va dispetcher', 'call koll колл telefonist телефонист dispetcher диспетчер'),
    (17, 'Buxgalter va moliyachi', 'buxgalter bugalter buhgalter hisobchi бухгалтер accountant iqtisodchi экономист moliyachi финансист'),
    (18, 'HR va kadrlar', 'hr рекрутер rekruter recruiter kadr кадров эйчар'),
    (19, 'Dasturchi va IT', 'dasturchi программист developer programmer разработчик frontend backend devops сисадмин it'),
    (20, 'Dizayner', 'dizayner дизайнер designer'),
    (21, 'Tarbiyachi va enaga', 'tarbiyachi воспитател enaga няня nanny'),
    (22, 'Oʻqituvchi va trener', 'oqituvchi oqtuvchi учител преподавател teacher repetitor репетитор ustoz trener тренер trainer'),
    (23, 'Hamshira', 'hamshira xamshira медсестр медбрат nurse'),
    (24, 'Shifokor', 'shifokor врач doctor doktor stomatolog стоматолог'),
    (25, 'Farmatsevt', 'farmatsevt фармацевт provizor провизор аптек dorixona'),
    (26, 'Sartarosh', 'sartarosh парикмахер barber барбер hairdresser stilist стилист'),
    (27, 'Goʻzallik ustasi', 'kosmetolog косметолог manikyur маникюр massaj массаж vizajist визажист'),
    (28, 'Tikuvchi', 'tikuvchi тикувчи швея швей seamstress tailor bichuvchi закройщик'),
    (29, 'Farrosh', 'farrosh farosh фаррош убор cleaner tozalovchi клининг xizmatkor горничн texnichka'),
    (30, 'Qorovul va xavfsizlik', 'qorovul qoriqchi охран guard security xavfsizlik nazoratchi сторож'),
    (31, 'Payvandchi', 'payvand сварщик svarshik svarchik welder'),
    (32, 'Elektrik', 'elektrik электрик elektromontaj электромонтаж electrician'),
    (33, 'Santexnik', 'santexnik сантехник plumber'),
    (34, 'Boʻyoqchi va suvoqchi', 'boyoqchi маляр malyar suvoqchi штукатур shtukatur отделочник'),
    (35, 'Plitka teruvchi', 'plitka плиточник kafel кафел'),
    (36, 'Duradgor va mebelchi', 'duradgor mebel мебел столяр stolyar плотник'),
    (37, 'Quruvchi', 'quruvchi строител builder gisht beton бетон armatura арматур монолит каменщик prorab прораб montaj монтаж'),
    (38, 'Avtomexanik va slesar', 'avtomexanik mexanik механик mechanic avtoslesar автослесар slesar слесар vulkaniz вулканиз моторист'),
    (39, 'Muhandis va texnolog', 'muhandis инженер engineer injener texnolog технолог arxitektor архитектор'),
    (40, 'Omborchi', 'ombor кладовщик warehouse sklad склад komplektov комплектов упаковщ qadoqlov'),
    (41, 'Yuk tashuvchi', 'yukchi yuk грузчик gruzchik loader'),
    (42, 'Logist va ekspeditor', 'logist логист ekspeditor экспедитор'),
    (43, 'Stanokchi', 'stanok станоч tokar токар frezer фрезер'),
    (44, 'Administrator', 'administrator администратор resepsh ресепш reception'),
    (45, 'Yurist', 'yurist юрист lawyer'),
    (46, 'Tarjimon', 'tarjimon переводчик translator'),
    (47, 'Kotib va ofis xodimi', 'kotib секретар ofis офис office'),
    (48, 'Rahbar va supervayzer', 'rahbar direktor директор руководител boshliq начальник supervayzer супервайзер'),
    (49, 'Bogʻbon va fermer', 'bogbon садовник fermer фермер chorva agronom агроном issiqxona теплиц'),
    (50, 'Menejer', 'menejer menedjer менеджер manager'),
    (51, 'Operator', 'operator оператор'),
    (52, 'Usta', 'usta мастер'),
    (53, 'Yordamchi va oddiy ishchi', 'yordamchi помощник assistent ассистент assistant разнорабоч raznorabo ishchi рабоч talaba студент')
  ) d(ord, trade, stems) cross join lateral regexp_split_to_table(d.stems, ' ') s;
$$;

-- Each different text once: a few thousand words against the dictionary, not
-- every vacancy against every trade.
create function public._trades_of(p_titles text[]) returns table (title text, trade text)
language sql stable parallel safe set search_path = pg_catalog as $$
  with t as materialized (select distinct x title from unnest(p_titles) x where x is not null),
  w as materialized (
    select t.title, word from t
     cross join lateral regexp_split_to_table(public.fold_job_search(left(t.title, 200)), '[^a-z0-9]+') word
     where word <> ''
  ), hit as materialized (
    select w.word, min(d.ord) ord
      from (select distinct word from w) w
      join public._trade_stems() d
        on case when length(d.stem) <= 3 then w.word = d.stem else starts_with(w.word, d.stem) end
     group by w.word
  ), best as (select w.title, min(h.ord) ord from w join hit h using (word) group by w.title)
  select t.title, n.trade from t
    left join best b on b.title = t.title
    left join (select distinct ord, trade from public._trade_stems()) n on n.ord = b.ord;
$$;
revoke all on function public._trade_stems(), public._trades_of(text[]) from public, anon, authenticated;

-- p_region / p_trade narrow it down. "interest" is how many times one open
-- vacancy was looked at in the period; the page compares it with the average.
-- Pay is monthly pay of the open vacancies, in so'm (USD at the admin's rate);
-- pay by the day, hour or task is left out rather than guessed into a month.
create function public.admin_market(p_from date, p_to date, p_region text default null, p_trade text default null)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_at(p_from);
  v_to   timestamptz := public._insight_at(p_to + 1);
  v_usd  numeric := public._subscription_setting('usd_uzs', 12500);
  v_jobs_t text[]; v_seek_t text[];
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  perform public._insight_check(p_from, p_to);
  select array_agg(distinct title) into v_jobs_t from public.jobs where status = 'open' and blocked_at is null;
  select array_agg(distinct d) into v_seek_t from public.profiles p,
         unnest(coalesce(nullif(p.desired_positions, '{}'), array[p.headline])) d where p.role = 'job_seeker';
  return (
    with tr as materialized (select * from public._trades_of(v_jobs_t || v_seek_t)),
    job as materialized (
      select j.id, j.title, j.company_id, j.posted_at >= v_from and j.posted_at < v_to as fresh,
             coalesce(tr.trade, '~' || coalesce(c.name, '')) trade, tr.trade is null as unsorted,
             coalesce(regexp_replace(j.region, '[ʻʼ‘’`]', '''', 'g'), '') region,
             case when coalesce(j.salary_period, 'month') = 'month' then nullif(
               coalesce((nullif(j.salary_min, 0) + nullif(j.salary_max, 0)) / 2, nullif(j.salary_max, 0), nullif(j.salary_min, 0), 0)
               * case when j.currency = 'USD' then v_usd else 1 end, 0) end pay
        from public.jobs j
        left join tr on tr.title = j.title
        left join public.job_categories c on c.id = j.category_id
       where j.status = 'open' and j.blocked_at is null and (j.expires_at is null or j.expires_at > now())
    ), v as (select job_id, sum(views) n from public.job_view_days where day between p_from and p_to group by 1),
    a as (select job_id, count(*) n from public.applications where applied_at >= v_from and applied_at < v_to group by 1),
    e as (select job_id, count(*) n from public.site_events
           where kind in ('phone_click', 'telegram_click') and at >= v_from and at < v_to and job_id is not null group by 1),
    j as materialized (
      select job.*, coalesce(v.n, 0) views, coalesce(a.n, 0) applications, coalesce(e.n, 0) contacts
        from job left join v on v.job_id = job.id left join a on a.job_id = job.id left join e on e.job_id = job.id
    ), s as materialized (  -- a person may look for several trades, each once
      select distinct p.id, tr.trade, coalesce(regexp_replace(p.desired_region, '[ʻʼ‘’`]', '''', 'g'), '') region,
             p.created_at >= v_from and p.created_at < v_to as fresh,
             nullif(p.desired_pay_min, 0) * case when p.desired_pay_currency = 'USD' then v_usd else 1 end pay
        from public.profiles p
        cross join lateral unnest(coalesce(nullif(p.desired_positions, '{}'), array[p.headline])) d
        join tr on tr.title = d
       where p.role = 'job_seeker' and p.suspended_at is null and tr.trade is not null
    ),
    jf as materialized (select * from j where (p_region is null or region = p_region) and (p_trade is null or trade = p_trade)),
    sf as materialized (select * from s where (p_region is null or region = p_region) and (p_trade is null or trade = p_trade)),
    jt as (select trade, count(*) open, count(*) filter (where fresh) fresh, count(distinct company_id) companies,
                  sum(views) views, sum(applications) applications, sum(contacts) contacts,
                  percentile_cont(0.5) within group (order by pay) filter (where pay >= 500000) pay,
                  percentile_cont(0.25) within group (order by pay) filter (where pay >= 500000) pay_low,
                  percentile_cont(0.75) within group (order by pay) filter (where pay >= 500000) pay_high,
                  count(*) filter (where pay >= 500000) paid
             from jf group by trade),
    st as (select trade, count(distinct id) seekers, count(distinct id) filter (where fresh) fresh_seekers,
                  percentile_cont(0.5) within group (order by pay) filter (where pay >= 500000) want
             from sf group by trade)
    select jsonb_build_object(
      'open', (select count(*) from jf), 'views', (select coalesce(sum(views), 0) from jf),
      'seekers', (select count(distinct id) from sf),
      'unsorted', (select count(*) from jf where unsorted),
      'rows', (select coalesce(jsonb_agg(to_jsonb(x) order by x.open desc, x.seekers desc, x.trade), '[]') from (
          select trade, coalesce(jt.open, 0) open, coalesce(jt.fresh, 0) fresh, coalesce(jt.companies, 0) companies,
                 coalesce(jt.views, 0) views, coalesce(jt.applications, 0) applications, coalesce(jt.contacts, 0) contacts,
                 round(jt.pay) pay, round(jt.pay_low) pay_low, round(jt.pay_high) pay_high, coalesce(jt.paid, 0) paid,
                 coalesce(st.seekers, 0) seekers, coalesce(st.fresh_seekers, 0) fresh_seekers, round(st.want) want
            from jt full join st using (trade)) x),
      'regions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.open desc, x.region), '[]') from (
          select region, coalesce(r.open, 0) open, coalesce(r.views, 0) views, r.pay, coalesce(q.seekers, 0) seekers from
            (select region, count(*) open, sum(views) views,
                    round(percentile_cont(0.5) within group (order by pay) filter (where pay >= 500000)) pay
               from j where p_trade is null or trade = p_trade group by region) r
            full join (select region, count(distinct id) seekers from s where p_trade is null or trade = p_trade group by region) q
              using (region)) x),
      'cells', (select coalesce(jsonb_agg(jsonb_build_object('t', trade, 'r', region, 'n', n)), '[]') from (
          select trade, region, count(*) n from j where region <> '' and trade in (
                 select trade from j where not unsorted group by trade order by count(*) desc, trade limit 15) group by 1, 2) x),
      'companies', case when p_trade is null then '[]'::jsonb else
          (select coalesce(jsonb_agg(to_jsonb(x) order by x.n desc, x.label), '[]') from (
             select c.name as label, count(*) n from jf join public.companies c on c.id = jf.company_id
              where not c.import_is_source group by c.id, c.name order by 2 desc, 1 limit 10) x) end,
      'untitled', (select coalesce(jsonb_agg(to_jsonb(x) order by x.n desc, x.label), '[]') from (
          select title as label, count(*) n from jf where unsorted group by title order by 2 desc, 1 limit 12) x)
    ));
end $$;
revoke all on function public.admin_market(date, date, text, text) from public, anon;
grant execute on function public.admin_market(date, date, text, text) to authenticated;
