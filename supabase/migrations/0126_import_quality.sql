-- ---------------------------------------------------------------------------
-- 0126 Vacancy import: only Uzbekistan, no scams, couriers only from known
-- employers, fewer reposts, and a point on the map.
--
-- The owner's rules for imported vacancies (2026-12-20):
--   * Only work inside Uzbekistan. The model now says where the work is
--     (`country`: "UZ" or "abroad"); an advert for work abroad is not listed.
--   * An advert with a fraud signal (job_scam_signals, 0106) is not listed at
--     all. It used to wait for an admin as a draft.
--   * A courier vacancy is listed only when the advert names an employer on
--     import_courier_employers (Uzum, Yandex, Korzinka, …). An unnamed
--     "courier" is how drug and contraband couriers are recruited.
--   * Channels repost each other's adverts under their own name. An advert
--     with no phone and no contact that repeats the role, region and pay of a
--     listed one from the last two weeks is the same vacancy.
--   * Every imported vacancy whose town the advert names gets a point near
--     that town's centre (uz_places), so it shows on the map and in the
--     distance filters. The region comes from the town when the model left it
--     out. No town, no point: a region alone is too wide for a distance.
--
-- A rejected post is `rejected` with the reason (`abroad`, `scam: …`,
-- `courier: unknown employer`), so the admin's import page counts it.
-- Open and draft imported vacancies without a point get one now.
-- ---------------------------------------------------------------------------

-- Towns: one row per spelling, keyed by uz_place_key().
create table if not exists public.uz_places (
  key    text primary key,
  region text not null,
  lat    double precision not null,
  lng    double precision not null
);
alter table public.uz_places enable row level security;
revoke all on public.uz_places from anon, authenticated;

-- lower() leaves Cyrillic as it is under the C locale (the test database);
-- spell it out so a match does not depend on the server's locale.
create or replace function public.import_lower(p text)
returns text
language sql
immutable
as $$
  select translate(lower(coalesce(p, '')),
                   'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯЎҚҒҲ',
                   'абвгдеёжзийклмнопрстуфхцчшщъыьэюяўқғҳ');
$$;

-- "Mirzo Ulug'bek tumani", "г. Ташкент", "Toshkent City" → a bare key.
-- Apostrophes, case and admin words (city, district) are dropped.
create or replace function public.uz_place_key(p_name text)
returns text
language sql
immutable
as $$
  select nullif(string_agg(w, '' order by n), '')
    from regexp_split_to_table(
           public.import_lower(translate(coalesce(p_name, ''), 'ʻʼ''‘’`ʹ´', '')),
           '[^a-zа-яёўқғҳ]+'
         ) with ordinality as t(w, n)
   where w <> ''
     and w not in ('shahri', 'shahar', 'shahridagi', 'sh', 'tumani', 'tuman',
                   'city', 'district', 'rayon', 'rayoni', 'gorod', 'shaharchasi',
                   'шаҳри', 'шаҳар', 'тумани', 'туман', 'город', 'г', 'район',
                   'р', 'н', 'рн', 'мкр', 'uzbekistan', 'ozbekiston');
$$;

-- The town an advert names (its city, else its district; for a list like
-- "Sergeli; Yunusobod" the first place). A region name is not a town.
create or replace function public.uz_place_lookup(p_city text, p_district text)
returns table (region text, lat double precision, lng double precision)
language sql
stable
set search_path = public
as $$
  select p.region, p.lat, p.lng
    from (values (1, p_city), (2, split_part(regexp_replace(coalesce(p_city, ''), '[;,/(]', ',', 'g'), ',', 1)),
                 (3, p_district), (4, split_part(regexp_replace(coalesce(p_district, ''), '[;,/(]', ',', 'g'), ',', 1))
         ) as c(n, name)
    join public.uz_places p on p.key = public.uz_place_key(c.name)
   where c.name !~* '(viloyat|вилоят|област|obl\.)'
   order by c.n
   limit 1;
$$;

-- About ±1.6 km, the same for the same vacancy, so the vacancies of one town
-- fan out instead of sitting on one point.
create or replace function public.import_jitter(p_seed text, p_axis int)
returns double precision
language sql
immutable
as $$
  select ((abs(hashtext(coalesce(p_seed, '') || ':' || p_axis)) % 1000) / 1000.0 - 0.5) * 0.03;
$$;

-- Employers whose courier vacancies are listed (a case-insensitive pattern
-- matched against the employer's name in the advert). Admins edit the list.
create table if not exists public.import_courier_employers (
  pattern text primary key
);
alter table public.import_courier_employers enable row level security;
revoke all on public.import_courier_employers from anon, authenticated;

insert into public.import_courier_employers (pattern) values
  ('uzum'), ('yandex'), ('express ?24'), ('wolt'), ('korzinka'), ('makro'),
  ('havas'), ('evos'), ('max ?way'), ('oqtepa'), ('bellissimo'), ('apex ?pizza'),
  ('sariq bola'), ('chopar'), ('safia'), ('kfc'), ('les ailes'), ('loook'),
  ('dodo'), ('feed ?up'), ('oson pochta'), ('uzpost|o''?zbekiston pochtasi'),
  ('bts'), ('fargo'), ('texnomart'), ('mediapark'), ('artel'), ('olcha')
on conflict do nothing;

create or replace function public.import_is_courier_role(p_title text)
returns boolean
language sql
immutable
as $$
  select public.import_lower(p_title) ~* '(kur(y|’|'')?er|курьер|courier|доставщик|yetkazib beruvchi)';
$$;

create or replace function public.import_trusted_courier_employer(p_name text)
returns boolean
language sql
stable
set search_path = public
as $$
  select p_name is not null and exists (
    select 1 from public.import_courier_employers e where public.import_lower(p_name) ~* e.pattern
  );
$$;

-- One vacancy of a post is not listed. The post stays `imported` if another
-- of its vacancies was.
create or replace function public.import_reject_post(p_post_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.imported_posts
     set status = case when status = 'imported' then status else 'rejected' end,
         reason = case when status = 'imported' then reason else left(p_reason, 500) end,
         processed_at = now(),
         claimed_at = null
   where id = p_post_id;
  perform set_config('app.importing', '', true);
end;
$$;

revoke all on function public.import_reject_post(uuid, text) from public, anon, authenticated;
grant execute on function public.import_reject_post(uuid, text) to service_role;

insert into public.uz_places (key, region, lat, lng) values
  ('toshkent', 'Toshkent shahri', 41.3111, 69.2797),
  ('tashkent', 'Toshkent shahri', 41.3111, 69.2797),
  ('ташкент', 'Toshkent shahri', 41.3111, 69.2797),
  ('тошкент', 'Toshkent shahri', 41.3111, 69.2797),
  ('toshkentcity', 'Toshkent shahri', 41.3111, 69.2797),
  ('tashkentcity', 'Toshkent shahri', 41.3111, 69.2797),
  ('bektemir', 'Toshkent shahri', 41.209, 69.334),
  ('бектемир', 'Toshkent shahri', 41.209, 69.334),
  ('chilonzor', 'Toshkent shahri', 41.275, 69.204),
  ('chilanzar', 'Toshkent shahri', 41.275, 69.204),
  ('чиланзар', 'Toshkent shahri', 41.275, 69.204),
  ('чилонзор', 'Toshkent shahri', 41.275, 69.204),
  ('чиланзарский', 'Toshkent shahri', 41.275, 69.204),
  ('mirobod', 'Toshkent shahri', 41.287, 69.288),
  ('mirabad', 'Toshkent shahri', 41.287, 69.288),
  ('миробод', 'Toshkent shahri', 41.287, 69.288),
  ('мирабад', 'Toshkent shahri', 41.287, 69.288),
  ('миробадский', 'Toshkent shahri', 41.287, 69.288),
  ('мирабадский', 'Toshkent shahri', 41.287, 69.288),
  ('mirzoulugbek', 'Toshkent shahri', 41.338, 69.334),
  ('мирзоулугбек', 'Toshkent shahri', 41.338, 69.334),
  ('мирзоулуғбек', 'Toshkent shahri', 41.338, 69.334),
  ('olmazor', 'Toshkent shahri', 41.348, 69.223),
  ('almazar', 'Toshkent shahri', 41.348, 69.223),
  ('олмазор', 'Toshkent shahri', 41.348, 69.223),
  ('алмазар', 'Toshkent shahri', 41.348, 69.223),
  ('алмазарский', 'Toshkent shahri', 41.348, 69.223),
  ('sergeli', 'Toshkent shahri', 41.227, 69.219),
  ('sergili', 'Toshkent shahri', 41.227, 69.219),
  ('сергели', 'Toshkent shahri', 41.227, 69.219),
  ('сергелийский', 'Toshkent shahri', 41.227, 69.219),
  ('shayxontohur', 'Toshkent shahri', 41.327, 69.236),
  ('shayxontoxur', 'Toshkent shahri', 41.327, 69.236),
  ('shaykhantahur', 'Toshkent shahri', 41.327, 69.236),
  ('шайхонтоҳур', 'Toshkent shahri', 41.327, 69.236),
  ('шайхантахур', 'Toshkent shahri', 41.327, 69.236),
  ('шайхантаурский', 'Toshkent shahri', 41.327, 69.236),
  ('uchtepa', 'Toshkent shahri', 41.29, 69.172),
  ('учтепа', 'Toshkent shahri', 41.29, 69.172),
  ('учтепинский', 'Toshkent shahri', 41.29, 69.172),
  ('yakkasaroy', 'Toshkent shahri', 41.286, 69.255),
  ('yakkasaray', 'Toshkent shahri', 41.286, 69.255),
  ('яккасарой', 'Toshkent shahri', 41.286, 69.255),
  ('яккасарай', 'Toshkent shahri', 41.286, 69.255),
  ('яккасарайский', 'Toshkent shahri', 41.286, 69.255),
  ('yashnobod', 'Toshkent shahri', 41.295, 69.335),
  ('yashnabad', 'Toshkent shahri', 41.295, 69.335),
  ('яшнобод', 'Toshkent shahri', 41.295, 69.335),
  ('яшнабад', 'Toshkent shahri', 41.295, 69.335),
  ('яшнабадский', 'Toshkent shahri', 41.295, 69.335),
  ('yunusobod', 'Toshkent shahri', 41.364, 69.288),
  ('yunusabad', 'Toshkent shahri', 41.364, 69.288),
  ('юнусобод', 'Toshkent shahri', 41.364, 69.288),
  ('юнусабад', 'Toshkent shahri', 41.364, 69.288),
  ('юнусабадский', 'Toshkent shahri', 41.364, 69.288),
  ('yangihayot', 'Toshkent shahri', 41.213, 69.16),
  ('янгихаёт', 'Toshkent shahri', 41.213, 69.16),
  ('янгихает', 'Toshkent shahri', 41.213, 69.16),
  ('nurafshon', 'Toshkent viloyati', 41.0425, 69.3578),
  ('нурафшон', 'Toshkent viloyati', 41.0425, 69.3578),
  ('нурафшан', 'Toshkent viloyati', 41.0425, 69.3578),
  ('chirchiq', 'Toshkent viloyati', 41.4689, 69.5822),
  ('chirchik', 'Toshkent viloyati', 41.4689, 69.5822),
  ('чирчиқ', 'Toshkent viloyati', 41.4689, 69.5822),
  ('чирчик', 'Toshkent viloyati', 41.4689, 69.5822),
  ('angren', 'Toshkent viloyati', 41.0167, 70.1436),
  ('ангрен', 'Toshkent viloyati', 41.0167, 70.1436),
  ('olmaliq', 'Toshkent viloyati', 40.8447, 69.5981),
  ('almalyk', 'Toshkent viloyati', 40.8447, 69.5981),
  ('олмалиқ', 'Toshkent viloyati', 40.8447, 69.5981),
  ('алмалык', 'Toshkent viloyati', 40.8447, 69.5981),
  ('bekobod', 'Toshkent viloyati', 40.2206, 69.2697),
  ('bekabad', 'Toshkent viloyati', 40.2206, 69.2697),
  ('бекобод', 'Toshkent viloyati', 40.2206, 69.2697),
  ('бекабад', 'Toshkent viloyati', 40.2206, 69.2697),
  ('ohangaron', 'Toshkent viloyati', 40.906, 69.638),
  ('axangaron', 'Toshkent viloyati', 40.906, 69.638),
  ('akhangaran', 'Toshkent viloyati', 40.906, 69.638),
  ('оҳангарон', 'Toshkent viloyati', 40.906, 69.638),
  ('ахангаран', 'Toshkent viloyati', 40.906, 69.638),
  ('yangiyol', 'Toshkent viloyati', 41.112, 69.047),
  ('yangiyul', 'Toshkent viloyati', 41.112, 69.047),
  ('янгийўл', 'Toshkent viloyati', 41.112, 69.047),
  ('янгиюль', 'Toshkent viloyati', 41.112, 69.047),
  ('parkent', 'Toshkent viloyati', 41.294, 69.676),
  ('паркент', 'Toshkent viloyati', 41.294, 69.676),
  ('паркентский', 'Toshkent viloyati', 41.294, 69.676),
  ('piskent', 'Toshkent viloyati', 40.897, 69.351),
  ('pskent', 'Toshkent viloyati', 40.897, 69.351),
  ('пискент', 'Toshkent viloyati', 40.897, 69.351),
  ('пскент', 'Toshkent viloyati', 40.897, 69.351),
  ('qibray', 'Toshkent viloyati', 41.388, 69.465),
  ('kibray', 'Toshkent viloyati', 41.388, 69.465),
  ('қибрай', 'Toshkent viloyati', 41.388, 69.465),
  ('кибрай', 'Toshkent viloyati', 41.388, 69.465),
  ('кибрайский', 'Toshkent viloyati', 41.388, 69.465),
  ('keles', 'Toshkent viloyati', 41.401, 69.207),
  ('келес', 'Toshkent viloyati', 41.401, 69.207),
  ('gazalkent', 'Toshkent viloyati', 41.558, 69.77),
  ('bostonliq', 'Toshkent viloyati', 41.558, 69.77),
  ('бўстонлиқ', 'Toshkent viloyati', 41.558, 69.77),
  ('бостанлык', 'Toshkent viloyati', 41.558, 69.77),
  ('газалкент', 'Toshkent viloyati', 41.558, 69.77),
  ('chinoz', 'Toshkent viloyati', 40.938, 68.765),
  ('chinaz', 'Toshkent viloyati', 40.938, 68.765),
  ('чиноз', 'Toshkent viloyati', 40.938, 68.765),
  ('чиназ', 'Toshkent viloyati', 40.938, 68.765),
  ('boka', 'Toshkent viloyati', 40.811, 69.198),
  ('бўка', 'Toshkent viloyati', 40.811, 69.198),
  ('бука', 'Toshkent viloyati', 40.811, 69.198),
  ('andijon', 'Andijon', 40.7821, 72.3442),
  ('andijan', 'Andijon', 40.7821, 72.3442),
  ('андижон', 'Andijon', 40.7821, 72.3442),
  ('андижан', 'Andijon', 40.7821, 72.3442),
  ('asaka', 'Andijon', 40.641, 72.239),
  ('асака', 'Andijon', 40.641, 72.239),
  ('xonobod', 'Andijon', 40.8, 72.98),
  ('khanabad', 'Andijon', 40.8, 72.98),
  ('хонобод', 'Andijon', 40.8, 72.98),
  ('ханабад', 'Andijon', 40.8, 72.98),
  ('shahrixon', 'Andijon', 40.713, 72.057),
  ('shaxrixon', 'Andijon', 40.713, 72.057),
  ('шаҳрихон', 'Andijon', 40.713, 72.057),
  ('шахрихан', 'Andijon', 40.713, 72.057),
  ('qorgontepa', 'Andijon', 40.733, 72.76),
  ('кўрғонтепа', 'Andijon', 40.733, 72.76),
  ('кургантепа', 'Andijon', 40.733, 72.76),
  ('fargona', 'Farg''ona', 40.3894, 71.7843),
  ('fergana', 'Farg''ona', 40.3894, 71.7843),
  ('ferghana', 'Farg''ona', 40.3894, 71.7843),
  ('фарғона', 'Farg''ona', 40.3894, 71.7843),
  ('фергана', 'Farg''ona', 40.3894, 71.7843),
  ('qoqon', 'Farg''ona', 40.5286, 70.9425),
  ('kokand', 'Farg''ona', 40.5286, 70.9425),
  ('қўқон', 'Farg''ona', 40.5286, 70.9425),
  ('коканд', 'Farg''ona', 40.5286, 70.9425),
  ('margilon', 'Farg''ona', 40.4711, 71.7247),
  ('margilan', 'Farg''ona', 40.4711, 71.7247),
  ('марғилон', 'Farg''ona', 40.4711, 71.7247),
  ('маргилан', 'Farg''ona', 40.4711, 71.7247),
  ('quvasoy', 'Farg''ona', 40.297, 71.98),
  ('kuvasay', 'Farg''ona', 40.297, 71.98),
  ('қувасой', 'Farg''ona', 40.297, 71.98),
  ('кувасай', 'Farg''ona', 40.297, 71.98),
  ('rishton', 'Farg''ona', 40.357, 71.284),
  ('rishtan', 'Farg''ona', 40.357, 71.284),
  ('риштон', 'Farg''ona', 40.357, 71.284),
  ('риштан', 'Farg''ona', 40.357, 71.284),
  ('beshariq', 'Farg''ona', 40.43, 70.61),
  ('бешариқ', 'Farg''ona', 40.43, 70.61),
  ('бешарык', 'Farg''ona', 40.43, 70.61),
  ('namangan', 'Namangan', 40.9983, 71.6726),
  ('наманган', 'Namangan', 40.9983, 71.6726),
  ('намаган', 'Namangan', 40.9983, 71.6726),
  ('chust', 'Namangan', 41.0, 71.24),
  ('чуст', 'Namangan', 41.0, 71.24),
  ('chortoq', 'Namangan', 41.069, 71.823),
  ('chartak', 'Namangan', 41.069, 71.823),
  ('чортоқ', 'Namangan', 41.069, 71.823),
  ('чартак', 'Namangan', 41.069, 71.823),
  ('kosonsoy', 'Namangan', 41.249, 71.548),
  ('kasansay', 'Namangan', 41.249, 71.548),
  ('косонсой', 'Namangan', 41.249, 71.548),
  ('касансай', 'Namangan', 41.249, 71.548),
  ('toraqorgon', 'Namangan', 41.005, 71.51),
  ('turakurgan', 'Namangan', 41.005, 71.51),
  ('тўрақўрғон', 'Namangan', 41.005, 71.51),
  ('туракурган', 'Namangan', 41.005, 71.51),
  ('pop', 'Namangan', 40.873, 71.109),
  ('поп', 'Namangan', 40.873, 71.109),
  ('пап', 'Namangan', 40.873, 71.109),
  ('samarqand', 'Samarqand', 39.6542, 66.9597),
  ('samarkand', 'Samarqand', 39.6542, 66.9597),
  ('самарқанд', 'Samarqand', 39.6542, 66.9597),
  ('самарканд', 'Samarqand', 39.6542, 66.9597),
  ('kattaqorgon', 'Samarqand', 39.899, 66.257),
  ('kattakurgan', 'Samarqand', 39.899, 66.257),
  ('каттақўрғон', 'Samarqand', 39.899, 66.257),
  ('каттакурган', 'Samarqand', 39.899, 66.257),
  ('urgut', 'Samarqand', 39.402, 67.243),
  ('ургут', 'Samarqand', 39.402, 67.243),
  ('bulungur', 'Samarqand', 39.76, 67.27),
  ('булунғур', 'Samarqand', 39.76, 67.27),
  ('булунгур', 'Samarqand', 39.76, 67.27),
  ('ishtixon', 'Samarqand', 39.966, 66.486),
  ('ishtikhan', 'Samarqand', 39.966, 66.486),
  ('иштихон', 'Samarqand', 39.966, 66.486),
  ('иштыхан', 'Samarqand', 39.966, 66.486),
  ('buxoro', 'Buxoro', 39.7747, 64.4286),
  ('bukhara', 'Buxoro', 39.7747, 64.4286),
  ('buhara', 'Buxoro', 39.7747, 64.4286),
  ('бухоро', 'Buxoro', 39.7747, 64.4286),
  ('бухара', 'Buxoro', 39.7747, 64.4286),
  ('kogon', 'Buxoro', 39.7222, 64.5528),
  ('kagan', 'Buxoro', 39.7222, 64.5528),
  ('когон', 'Buxoro', 39.7222, 64.5528),
  ('каган', 'Buxoro', 39.7222, 64.5528),
  ('gijduvon', 'Buxoro', 40.1, 64.68),
  ('gijduvan', 'Buxoro', 40.1, 64.68),
  ('ғиждувон', 'Buxoro', 40.1, 64.68),
  ('гиждуван', 'Buxoro', 40.1, 64.68),
  ('qorakol', 'Buxoro', 39.5, 63.85),
  ('karakul', 'Buxoro', 39.5, 63.85),
  ('қоракўл', 'Buxoro', 39.5, 63.85),
  ('каракуль', 'Buxoro', 39.5, 63.85),
  ('romitan', 'Buxoro', 39.93, 64.38),
  ('ромитан', 'Buxoro', 39.93, 64.38),
  ('shofirkon', 'Buxoro', 40.12, 64.5),
  ('shafirkan', 'Buxoro', 40.12, 64.5),
  ('шофиркон', 'Buxoro', 40.12, 64.5),
  ('шафиркан', 'Buxoro', 40.12, 64.5),
  ('vobkent', 'Buxoro', 40.03, 64.51),
  ('vabkent', 'Buxoro', 40.03, 64.51),
  ('вобкент', 'Buxoro', 40.03, 64.51),
  ('вабкент', 'Buxoro', 40.03, 64.51),
  ('navoiy', 'Navoiy', 40.0844, 65.3792),
  ('navoi', 'Navoiy', 40.0844, 65.3792),
  ('навоий', 'Navoiy', 40.0844, 65.3792),
  ('навои', 'Navoiy', 40.0844, 65.3792),
  ('zarafshon', 'Navoiy', 41.5725, 64.2036),
  ('zarafshan', 'Navoiy', 41.5725, 64.2036),
  ('зарафшон', 'Navoiy', 41.5725, 64.2036),
  ('зарафшан', 'Navoiy', 41.5725, 64.2036),
  ('uchquduq', 'Navoiy', 42.157, 63.556),
  ('uchkuduk', 'Navoiy', 42.157, 63.556),
  ('учқудуқ', 'Navoiy', 42.157, 63.556),
  ('учкудук', 'Navoiy', 42.157, 63.556),
  ('nurota', 'Navoiy', 40.561, 65.688),
  ('nurata', 'Navoiy', 40.561, 65.688),
  ('нурота', 'Navoiy', 40.561, 65.688),
  ('нурата', 'Navoiy', 40.561, 65.688),
  ('karmana', 'Navoiy', 40.13, 65.36),
  ('кармана', 'Navoiy', 40.13, 65.36),
  ('qarshi', 'Qashqadaryo', 38.86, 65.7847),
  ('karshi', 'Qashqadaryo', 38.86, 65.7847),
  ('қарши', 'Qashqadaryo', 38.86, 65.7847),
  ('карши', 'Qashqadaryo', 38.86, 65.7847),
  ('shahrisabz', 'Qashqadaryo', 39.0578, 66.8306),
  ('shaxrisabz', 'Qashqadaryo', 39.0578, 66.8306),
  ('shakhrisabz', 'Qashqadaryo', 39.0578, 66.8306),
  ('шаҳрисабз', 'Qashqadaryo', 39.0578, 66.8306),
  ('шахрисабз', 'Qashqadaryo', 39.0578, 66.8306),
  ('kitob', 'Qashqadaryo', 39.12, 66.88),
  ('kitab', 'Qashqadaryo', 39.12, 66.88),
  ('китоб', 'Qashqadaryo', 39.12, 66.88),
  ('китаб', 'Qashqadaryo', 39.12, 66.88),
  ('guzor', 'Qashqadaryo', 38.62, 66.25),
  ('guzar', 'Qashqadaryo', 38.62, 66.25),
  ('ғузор', 'Qashqadaryo', 38.62, 66.25),
  ('гузар', 'Qashqadaryo', 38.62, 66.25),
  ('koson', 'Qashqadaryo', 39.04, 65.58),
  ('kasan', 'Qashqadaryo', 39.04, 65.58),
  ('косон', 'Qashqadaryo', 39.04, 65.58),
  ('касан', 'Qashqadaryo', 39.04, 65.58),
  ('muborak', 'Qashqadaryo', 39.25, 65.15),
  ('mubarek', 'Qashqadaryo', 39.25, 65.15),
  ('муборак', 'Qashqadaryo', 39.25, 65.15),
  ('мубарек', 'Qashqadaryo', 39.25, 65.15),
  ('chiroqchi', 'Qashqadaryo', 39.03, 66.57),
  ('chirakchi', 'Qashqadaryo', 39.03, 66.57),
  ('чироқчи', 'Qashqadaryo', 39.03, 66.57),
  ('чиракчи', 'Qashqadaryo', 39.03, 66.57),
  ('yakkabog', 'Qashqadaryo', 38.98, 66.68),
  ('yakkabag', 'Qashqadaryo', 38.98, 66.68),
  ('яккабоғ', 'Qashqadaryo', 38.98, 66.68),
  ('яккабаг', 'Qashqadaryo', 38.98, 66.68),
  ('termiz', 'Surxondaryo', 37.2242, 67.2783),
  ('termez', 'Surxondaryo', 37.2242, 67.2783),
  ('термиз', 'Surxondaryo', 37.2242, 67.2783),
  ('термез', 'Surxondaryo', 37.2242, 67.2783),
  ('denov', 'Surxondaryo', 38.2678, 67.8942),
  ('denau', 'Surxondaryo', 38.2678, 67.8942),
  ('денов', 'Surxondaryo', 38.2678, 67.8942),
  ('денау', 'Surxondaryo', 38.2678, 67.8942),
  ('sherobod', 'Surxondaryo', 37.67, 67.0),
  ('sherabad', 'Surxondaryo', 37.67, 67.0),
  ('шеробод', 'Surxondaryo', 37.67, 67.0),
  ('шерабад', 'Surxondaryo', 37.67, 67.0),
  ('shorchi', 'Surxondaryo', 38.0, 67.79),
  ('shurchi', 'Surxondaryo', 38.0, 67.79),
  ('шўрчи', 'Surxondaryo', 38.0, 67.79),
  ('шурчи', 'Surxondaryo', 38.0, 67.79),
  ('jarqorgon', 'Surxondaryo', 37.5, 67.42),
  ('jarkurgan', 'Surxondaryo', 37.5, 67.42),
  ('жарқўрғон', 'Surxondaryo', 37.5, 67.42),
  ('джаркурган', 'Surxondaryo', 37.5, 67.42),
  ('boysun', 'Surxondaryo', 38.21, 67.2),
  ('baysun', 'Surxondaryo', 38.21, 67.2),
  ('бойсун', 'Surxondaryo', 38.21, 67.2),
  ('байсун', 'Surxondaryo', 38.21, 67.2),
  ('jizzax', 'Jizzax', 40.1158, 67.8422),
  ('jizzakh', 'Jizzax', 40.1158, 67.8422),
  ('jizax', 'Jizzax', 40.1158, 67.8422),
  ('жиззах', 'Jizzax', 40.1158, 67.8422),
  ('джизак', 'Jizzax', 40.1158, 67.8422),
  ('zomin', 'Jizzax', 39.96, 68.4),
  ('zaamin', 'Jizzax', 39.96, 68.4),
  ('зомин', 'Jizzax', 39.96, 68.4),
  ('заамин', 'Jizzax', 39.96, 68.4),
  ('gallaorol', 'Jizzax', 40.02, 67.59),
  ('gallyaaral', 'Jizzax', 40.02, 67.59),
  ('ғаллаорол', 'Jizzax', 40.02, 67.59),
  ('галляарал', 'Jizzax', 40.02, 67.59),
  ('dostlik', 'Jizzax', 40.52, 68.03),
  ('дўстлик', 'Jizzax', 40.52, 68.03),
  ('дустлик', 'Jizzax', 40.52, 68.03),
  ('guliston', 'Sirdaryo', 40.4897, 68.7842),
  ('gulistan', 'Sirdaryo', 40.4897, 68.7842),
  ('гулистон', 'Sirdaryo', 40.4897, 68.7842),
  ('гулистан', 'Sirdaryo', 40.4897, 68.7842),
  ('yangiyer', 'Sirdaryo', 40.275, 68.822),
  ('янгиер', 'Sirdaryo', 40.275, 68.822),
  ('shirin', 'Sirdaryo', 40.23, 69.12),
  ('ширин', 'Sirdaryo', 40.23, 69.12),
  ('urganch', 'Xorazm', 41.55, 60.6333),
  ('urgench', 'Xorazm', 41.55, 60.6333),
  ('урганч', 'Xorazm', 41.55, 60.6333),
  ('ургенч', 'Xorazm', 41.55, 60.6333),
  ('xiva', 'Xorazm', 41.3783, 60.3639),
  ('khiva', 'Xorazm', 41.3783, 60.3639),
  ('хива', 'Xorazm', 41.3783, 60.3639),
  ('xonqa', 'Xorazm', 41.47, 60.79),
  ('khanka', 'Xorazm', 41.47, 60.79),
  ('хонқа', 'Xorazm', 41.47, 60.79),
  ('ханка', 'Xorazm', 41.47, 60.79),
  ('hazorasp', 'Xorazm', 41.32, 61.07),
  ('xazorasp', 'Xorazm', 41.32, 61.07),
  ('ҳазорасп', 'Xorazm', 41.32, 61.07),
  ('хазарасп', 'Xorazm', 41.32, 61.07),
  ('shovot', 'Xorazm', 41.65, 60.3),
  ('shavat', 'Xorazm', 41.65, 60.3),
  ('шовот', 'Xorazm', 41.65, 60.3),
  ('шават', 'Xorazm', 41.65, 60.3),
  ('gurlan', 'Xorazm', 41.84, 60.39),
  ('гурлан', 'Xorazm', 41.84, 60.39),
  ('nukus', 'Qoraqalpog''iston', 42.4531, 59.6103),
  ('nokis', 'Qoraqalpog''iston', 42.4531, 59.6103),
  ('нукус', 'Qoraqalpog''iston', 42.4531, 59.6103),
  ('нокис', 'Qoraqalpog''iston', 42.4531, 59.6103),
  ('xojeli', 'Qoraqalpog''iston', 42.4, 59.45),
  ('xojayli', 'Qoraqalpog''iston', 42.4, 59.45),
  ('khodjeyli', 'Qoraqalpog''iston', 42.4, 59.45),
  ('хўжайли', 'Qoraqalpog''iston', 42.4, 59.45),
  ('ходжейли', 'Qoraqalpog''iston', 42.4, 59.45),
  ('chimboy', 'Qoraqalpog''iston', 42.93, 59.78),
  ('chimbay', 'Qoraqalpog''iston', 42.93, 59.78),
  ('чимбой', 'Qoraqalpog''iston', 42.93, 59.78),
  ('чимбай', 'Qoraqalpog''iston', 42.93, 59.78),
  ('tortkol', 'Qoraqalpog''iston', 41.55, 61.0),
  ('turtkul', 'Qoraqalpog''iston', 41.55, 61.0),
  ('тўрткўл', 'Qoraqalpog''iston', 41.55, 61.0),
  ('турткуль', 'Qoraqalpog''iston', 41.55, 61.0),
  ('beruniy', 'Qoraqalpog''iston', 41.69, 60.75),
  ('beruni', 'Qoraqalpog''iston', 41.69, 60.75),
  ('беруний', 'Qoraqalpog''iston', 41.69, 60.75),
  ('беруни', 'Qoraqalpog''iston', 41.69, 60.75),
  ('qongirot', 'Qoraqalpog''iston', 43.05, 58.84),
  ('kungrad', 'Qoraqalpog''iston', 43.05, 58.84),
  ('қўнғирот', 'Qoraqalpog''iston', 43.05, 58.84),
  ('кунград', 'Qoraqalpog''iston', 43.05, 58.84),
  ('taxiatosh', 'Qoraqalpog''iston', 42.32, 59.6),
  ('taxiatash', 'Qoraqalpog''iston', 42.32, 59.6),
  ('takhiatash', 'Qoraqalpog''iston', 42.32, 59.6),
  ('тахиатош', 'Qoraqalpog''iston', 42.32, 59.6),
  ('тахиаташ', 'Qoraqalpog''iston', 42.32, 59.6)
on conflict (key) do update set region = excluded.region, lat = excluded.lat, lng = excluded.lng;

-- import_vacancy: 0110's, with the rules above.
create or replace function public.import_vacancy(
  p_post_id uuid,
  p_vacancy jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post        public.imported_posts%rowtype;
  v_source      public.import_sources%rowtype;
  v_title       text := left(nullif(btrim(coalesce(p_vacancy->>'title', '')), ''), 120);
  v_company     text := left(nullif(btrim(coalesce(p_vacancy->>'company_name', '')), ''), 120);
  v_key         text;
  v_company_id  uuid;
  v_region      text := nullif(btrim(coalesce(p_vacancy->>'region', '')), '');
  v_city        text := left(nullif(btrim(coalesce(p_vacancy->>'city', '')), ''), 120);
  v_district    text := left(nullif(btrim(coalesce(p_vacancy->>'district', '')), ''), 120);
  v_job_type    text := nullif(btrim(coalesce(p_vacancy->>'job_type', '')), '');
  v_period      text := coalesce(nullif(btrim(coalesce(p_vacancy->>'salary_period', '')), ''), 'month');
  v_currency    text := upper(coalesce(nullif(btrim(coalesce(p_vacancy->>'currency', '')), ''), 'UZS'));
  v_min         numeric;
  v_max         numeric;
  v_phone       text := left(nullif(btrim(coalesce(p_vacancy->>'contact_phone', '')), ''), 32);
  v_contact     text := left(nullif(btrim(coalesce(p_vacancy->>'contact_telegram', '')), ''), 64);
  v_category_id uuid;
  v_fingerprint text;
  v_job_id      uuid;
  v_slug        text;
  v_publish     boolean;
  v_url         text;
  v_digits      text;
  v_title_key   text;
  v_desc        text := left(nullif(btrim(coalesce(p_vacancy->>'description', '')), ''), 5000);
  v_reqs        text := left(nullif(btrim(coalesce(p_vacancy->>'requirements', '')), ''), 3000);
  v_signals     text[] := '{}';
  v_label       text;
  v_country     text := lower(nullif(btrim(coalesce(p_vacancy->>'country', '')), ''));
  v_named       text := nullif(btrim(coalesce(p_vacancy->>'company_name', '')), '');
  v_place_region text;
  v_lat         double precision;
  v_lng         double precision;
begin
  select * into v_post from public.imported_posts where id = p_post_id for update;
  if not found then raise exception 'post not found'; end if;
  select * into v_source from public.import_sources where id = v_post.source_id;
  if v_title is null then raise exception 'title is required'; end if;

  perform set_config('app.importing', '1', true);

  -- The source as people see it: its title, else the channel's name or the
  -- site's host (never a whole URL).
  v_label := coalesce(
    v_source.title,
    case when v_source.kind = 'telegram' then v_source.handle
         else regexp_replace(v_source.handle, '^https?://(www\.)?([^/?#]+).*$', '\2') end
  );

  -- Only work inside Uzbekistan is listed (0126).
  if v_country = 'abroad' then
    perform public.import_reject_post(p_post_id, 'abroad');
    return null;
  end if;
  -- A courier vacancy is listed only from an employer people know (0126):
  -- an unnamed "courier" can be a cover for carrying anything.
  if public.import_is_courier_role(v_title)
     and not public.import_trusted_courier_employer(v_named) then
    perform public.import_reject_post(p_post_id, 'courier: unknown employer');
    return null;
  end if;

  -- Employer: the post's name, else the source itself.
  v_company := coalesce(v_company, v_label);
  v_key := coalesce(public.import_company_key(v_company), 'source:' || v_source.id::text);

  select id into v_company_id
    from public.companies
   where import_key = v_key and owner_id is null;
  if v_company_id is null then
    v_slug := coalesce(
      nullif(trim(both '-' from regexp_replace(lower(v_company), '[^a-z0-9]+', '-', 'g')), ''),
      'company'
    ) || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);
    insert into public.companies (name, slug, import_key)
    values (v_company, left(v_slug, 80), v_key)
    on conflict do nothing
    returning id into v_company_id;
    if v_company_id is null then
      select id into v_company_id
        from public.companies
       where import_key = v_key and owner_id is null;
    end if;
  end if;

  if v_region is not null and not (v_region = any (public.import_region_names())) then
    v_region := null;
  end if;
  -- The town the advert names gives the region when the model left it out,
  -- and a point near its centre (0126).
  select pl.region, pl.lat, pl.lng
    into v_place_region, v_lat, v_lng
    from public.uz_place_lookup(v_city, v_district) pl;
  v_region := coalesce(v_region, v_place_region, v_source.default_region);
  if v_place_region is distinct from v_region then
    v_lat := null;
    v_lng := null;
  end if;

  if v_job_type is not null and v_job_type not in
     ('full_time','part_time','contract','internship','temporary','rotational') then
    v_job_type := null;
  end if;
  if v_period not in ('hour','day','week','month','year','shift','task') then
    v_period := 'month';
  end if;
  if v_currency not in ('UZS','USD') then v_currency := 'UZS'; end if;

  begin
    v_min := nullif((p_vacancy->>'salary_min')::numeric, 0);
    v_max := nullif((p_vacancy->>'salary_max')::numeric, 0);
  exception when others then
    v_min := null;
    v_max := null;
  end;
  if v_min is not null and v_min < 0 then v_min := null; end if;
  if v_max is not null and v_max < 0 then v_max := null; end if;
  if v_min is not null and v_max is not null and v_min > v_max then
    v_max := null;
  end if;

  select id into v_category_id
    from public.job_categories
   where slug = nullif(btrim(coalesce(p_vacancy->>'category', '')), '');
  v_category_id := coalesce(v_category_id, v_source.default_category_id);

  -- A listing page links each vacancy to its own page; a channel post or a
  -- feed item is the vacancy's page itself.
  if v_source.kind = 'web' and coalesce(p_vacancy->>'url', '') ~* '^https?://[^[:space:]]+$' then
    v_url := left(p_vacancy->>'url', 500);
  end if;

  -- The same vacancy from two channels, or posted again next week. Channels
  -- repost each other with their own header and footer, so the text differs
  -- and the employer's name is often missing: the phone (else the Telegram
  -- contact) with the role is what stays the same. Only an advert with no
  -- contact at all is keyed by its employer and its own page.
  v_digits := right(nullif(regexp_replace(coalesce(v_phone, ''), '[^0-9]', '', 'g'), ''), 9);
  v_title_key := regexp_replace(lower(v_title), '[[:space:][:punct:]]+', ' ', 'g');
  v_fingerprint := md5(case
    when length(v_digits) >= 7 then 'p|' || v_digits
    when v_contact is not null then 't|' || lower(regexp_replace(v_contact, '^@', ''))
    else 'c|' || v_key || '|' || coalesce(v_url, '')
  end || '|' || v_title_key);
  -- Two readers can reach the same advert from two channels at once.
  perform pg_advisory_xact_lock(hashtext('import:' || v_fingerprint));
  select id into v_job_id
    from public.jobs
   where import_fingerprint = v_fingerprint
     and status <> 'closed'
     and created_at > now() - interval '30 days'
   limit 1;
  if v_job_id is not null then
    update public.imported_posts
       set status = case when status = 'imported' then status else 'duplicate' end,
           processed_at = now(),
           claimed_at = null
     where id = p_post_id;
    perform set_config('app.importing', '', true);
    return v_job_id;
  end if;

  -- An advert with no phone, no contact and no page of its own, reposted by
  -- another channel under the channel's own name: the same role, place and
  -- pay within two weeks is the same vacancy (0126).
  if length(coalesce(v_digits, '')) < 7 and v_contact is null and v_url is null then
    select j.id into v_job_id
      from public.jobs j
     where j.source_name is not null
       and j.status <> 'closed'
       and j.created_at > now() - interval '14 days'
       and regexp_replace(lower(j.title), '[[:space:][:punct:]]+', ' ', 'g') = v_title_key
       and j.region is not distinct from v_region
       and j.salary_min is not distinct from v_min
       and j.salary_max is not distinct from v_max
       and coalesce(j.contact_phone, '') = ''
       and j.source_contact is null
     limit 1;
    if v_job_id is not null then
      update public.imported_posts
         set status = case when status = 'imported' then status else 'duplicate' end,
             processed_at = now(),
             claimed_at = null
       where id = p_post_id;
      perform set_config('app.importing', '', true);
      return v_job_id;
    end if;
  end if;

  -- An advert that asks the applicant for money, keeps a passport or promises
  -- an impossible wage is not listed at all (0126; it used to wait for an
  -- admin as a draft).
  begin
    v_signals := public.job_scam_signals(
      concat_ws(' ', v_title, v_desc, v_reqs),
      greatest(coalesce(v_min, 0), coalesce(v_max, 0)),
      v_currency,
      v_period
    );
  exception when others then
    v_signals := '{}';
  end;
  if cardinality(v_signals) > 0 then
    perform public.import_reject_post(p_post_id, 'scam: ' || array_to_string(v_signals, ', '));
    return null;
  end if;
  v_publish := v_source.auto_publish;

  insert into public.jobs (
    company_id, title, description, requirements, category_id, job_type,
    city, region, district, country, salary_min, salary_max, currency,
    salary_period, contact_phone, show_phone_on_listing,
    source_name, source_url, source_contact, import_fingerprint,
    status, posted_at, expires_at, lat, lng
  ) values (
    v_company_id,
    v_title,
    v_desc,
    v_reqs,
    v_category_id,
    v_job_type,
    coalesce(v_city, v_district, v_region),
    v_region,
    v_district,
    'Uzbekistan',
    v_min,
    v_max,
    v_currency,
    v_period,
    v_phone,
    v_phone is not null,
    v_label,
    coalesce(v_url, v_post.external_url, v_source.handle),
    v_contact,
    v_fingerprint,
    case when v_publish then 'open' else 'draft' end,
    now(),
    now() + interval '30 days',
    v_lat + public.import_jitter(v_fingerprint, 1),
    v_lng + public.import_jitter(v_fingerprint, 2)
  )
  returning id into v_job_id;

  update public.imported_posts
     set status = 'imported',
         job_ids = array_append(job_ids, v_job_id),
         reason = case when cardinality(v_signals) > 0
                       then 'held: ' || array_to_string(v_signals, ', ')
                       else reason end,
         processed_at = now(),
         claimed_at = null
   where id = p_post_id;

  -- The flag is transaction-local; clear it so nothing later in the same
  -- transaction inherits it.
  perform set_config('app.importing', '', true);
  return v_job_id;
end;
$$;
revoke all on function public.import_vacancy(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_vacancy(uuid, jsonb) to service_role;

-- Imported vacancies already listed or waiting: a point from their town, and
-- the region the town gives where none was set.
do $$
begin
  perform set_config('app.importing', '1', true);
  with x as (
    select j.id, pl.region as place_region, pl.lat, pl.lng,
           coalesce(j.import_fingerprint, j.id::text) as seed
      from public.jobs j
      cross join lateral public.uz_place_lookup(j.city, j.district) pl
     where j.source_name is not null
       and j.status in ('open', 'draft')
       and j.lat is null
       and (j.region is null or j.region = pl.region)
  )
  update public.jobs j
     set region = coalesce(j.region, x.place_region),
         lat = x.lat + public.import_jitter(x.seed, 1),
         lng = x.lng + public.import_jitter(x.seed, 2)
    from x
   where j.id = x.id;
  perform set_config('app.importing', '', true);
end;
$$;
