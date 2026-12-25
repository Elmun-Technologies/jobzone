-- ---------------------------------------------------------------------------
-- 0155_interview_verdict.sql
-- The AI screening (0121) says more, for more vacancies:
--
--   * Reasoning. Every test ends with a few questions of medium difficulty
--     (sums, series, order, simple logic) from one shared bank, the inactive
--     track `reasoning`. They count in the test score like any other question
--     and the scorecard shows them apart. It is a work-reasoning check, not a
--     validated IQ test, and is never called one.
--   * Hard and soft skills. Each competency has a `kind`; the scorecard groups
--     and averages them.
--   * Any trade. The track `general` interviews for a vacancy no other track
--     fits, led by the vacancy's own requirements.
--   * Fit. What the vacancy states as required (skills, licences, languages,
--     night shift, schedule) reaches the agent; its scoring says for each one
--     whether the candidate meets it. An unmet one keeps the recommendation
--     at `consider` at best. Age and sex are never handed over, whatever the
--     vacancy says.
--
-- Still true: the agent recommends, the employer decides, and the candidate
-- never sees a score.
-- ---------------------------------------------------------------------------

alter table public.screening_tracks drop constraint if exists screening_tracks_test_size_check;
alter table public.screening_tracks
  add constraint screening_tracks_test_size_check check (test_size between 0 and 30),
  add column reasoning_size int not null default 5 check (reasoning_size between 0 and 15);

alter table public.screening_sessions
  -- [{type, value, met: yes|partly|no|unknown, evidence}]
  add column fit jsonb;

-- hard = the trade itself, soft = how the person works with people and duty.
update public.screening_tracks t
   set competencies = (
         select jsonb_agg(c || jsonb_build_object('kind',
                  case when c ->> 'key' in ('selling', 'cash_accuracy', 'needs_discovery', 'objections', 'accuracy')
                       then 'hard' else 'soft' end) order by ord)
           from jsonb_array_elements(t.competencies) with ordinality as e(c, ord)),
       updated_at = now()
 where t.code in ('retail_sales', 'call_center');

insert into public.screening_tracks
  (code, category_slugs, name, competencies, interview_guide, test_size, test_minutes, reasoning_size, is_active)
values
('reasoning', '{}',
 '{"uz": "Mantiqiy fikrlash", "ru": "Логическое мышление", "en": "Reasoning"}', '[]', '{}', 0, 3, 0, false),
('general', '{}',
 '{"uz": "Umumiy (har qanday kasb)", "ru": "Общее (любая профессия)", "en": "General (any trade)"}',
 $json$[
  {"key": "job_knowledge", "weight": 1.4, "kind": "hard",
   "name": {"uz": "Ishni bilishi", "ru": "Знание работы", "en": "Knowledge of the job"},
   "rubric": {"1": "Cannot say how the main work of this vacancy is done, or describes it wrongly.",
              "3": "Names the main steps and tools correctly but generally, without details of their own work.",
              "5": "Describes the work step by step with the right tools, order, norms and typical mistakes, clearly from own practice."}},
  {"key": "experience", "weight": 1.2, "kind": "hard",
   "name": {"uz": "Tegishli tajriba", "ru": "Подходящий опыт", "en": "Relevant experience"},
   "rubric": {"1": "No related work, study or practice, or nothing concrete about it.",
              "3": "Some related work or solid practice; can say where, how long and what they did.",
              "5": "Has done the same work at a similar place and volume, with concrete results."}},
  {"key": "problem_solving", "weight": 1.0, "kind": "soft",
   "name": {"uz": "Muammoni hal qilish", "ru": "Решение проблем", "en": "Problem solving"},
   "rubric": {"1": "Waits for others or gives no idea what to do.",
              "3": "Suggests a sensible first step and asks for help in time.",
              "5": "Finds the cause, acts in a sensible order, informs the right people, and shows it with a real case."}},
  {"key": "reliability", "weight": 1.0, "kind": "soft",
   "name": {"uz": "Masʼuliyat va intizom", "ru": "Ответственность и дисциплина", "en": "Reliability"},
   "rubric": {"1": "Lateness or no-shows treated as normal; blames others.",
              "3": "Generally on time; would warn the manager if late.",
              "5": "Concrete examples of punctuality, keeping promises, taking responsibility for a mistake."}},
  {"key": "teamwork", "weight": 0.8, "kind": "soft",
   "name": {"uz": "Odamlar bilan ishlash", "ru": "Работа с людьми", "en": "Working with people"},
   "rubric": {"1": "Speaks of colleagues or clients with contempt, or avoids any contact.",
              "3": "Polite and cooperative in ordinary situations.",
              "5": "Shows with a real case how they settled a disagreement or helped a colleague or client."}}
 ]$json$::jsonb,
 $json${
  "uz": [
   {"competency": "job_knowledge", "question": "Shu ishning eng asosiy vazifasini boshidan oxirigacha qanday bajarishingizni bosqichma-bosqich aytib bering."},
   {"competency": "experience", "question": "Shunga oʻxshash ishni qayerda, qancha vaqt va qanday hajmda qilgansiz? Tajribangiz boʻlmasa, qayerda oʻrgangansiz?"},
   {"competency": "problem_solving", "question": "Ish paytida biror narsa kutilganidek chiqmagan holatni aytib bering. Siz nima qildingiz?"},
   {"competency": "reliability", "question": "Ishda xato qilgan yoki kechikkan paytingizni eslang. Keyin nima qildingiz?"},
   {"competency": "teamwork", "question": "Hamkasb yoki mijoz bilan kelisha olmagan bir holatni aytib bering. U qanday tugadi?"}
  ],
  "ru": [
   {"competency": "job_knowledge", "question": "Расскажите по шагам, как вы выполняете главную задачу этой работы от начала до конца."},
   {"competency": "experience", "question": "Где, как долго и в каком объёме вы делали похожую работу? Если опыта нет, где вы этому учились?"},
   {"competency": "problem_solving", "question": "Вспомните случай, когда на работе что-то пошло не так. Что вы сделали?"},
   {"competency": "reliability", "question": "Вспомните, когда вы ошиблись или опоздали на работе. Что вы сделали потом?"},
   {"competency": "teamwork", "question": "Расскажите о случае, когда вы не могли договориться с коллегой или клиентом. Чем это закончилось?"}
  ]
 }$json$::jsonb, 0, 3, 8, true);

-- Twenty questions, the same ones in both languages.
insert into public.screening_test_items (track_code, lang, competency, prompt, options, correct)
select 'reasoning', v.lang, 'reasoning', v.prompt, v.options::jsonb, v.correct
  from (values
  ('uz', 'Qator davomini toping: 3, 6, 12, 24, …',
   '["36", "48", "30", "46"]', 1),
  ('ru', 'Продолжите ряд: 3, 6, 12, 24, …',
   '["36", "48", "30", "46"]', 1),
  ('uz', 'Qator davomini toping: 2, 5, 10, 17, 26, …',
   '["37", "36", "35", "39"]', 0),
  ('ru', 'Продолжите ряд: 2, 5, 10, 17, 26, …',
   '["37", "36", "35", "39"]', 0),
  ('uz', 'Qator davomini toping: 81, 27, 9, 3, …',
   '["0", "1,5", "2", "1"]', 3),
  ('ru', 'Продолжите ряд: 81, 27, 9, 3, …',
   '["0", "1,5", "2", "1"]', 3),
  ('uz', 'Bir ishni 5 kishi 6 kunda tugatadi. Shu ishni xuddi shunday tezlikda 3 kishi necha kunda tugatadi?',
   '["8", "9", "10", "12"]', 2),
  ('ru', 'Работу выполняют 5 человек за 6 дней. За сколько дней её выполнят 3 человека с той же скоростью?',
   '["8", "9", "10", "12"]', 2),
  ('uz', '7 ta qutining har birida 24 donadan mahsulot bor, yana 15 dona alohida turibdi. Jami nechta?',
   '["168", "183", "173", "193"]', 1),
  ('ru', 'В 7 коробках по 24 штуки, и ещё 15 штук лежат отдельно. Сколько всего?',
   '["168", "183", "173", "193"]', 1),
  ('uz', 'Ali Validan baland, Vali Sobirdan baland. Eng pasti kim?',
   '["Sobir", "Vali", "Ali", "Aniqlab boʻlmaydi"]', 0),
  ('ru', 'Али выше Вали, Вали выше Собира. Кто самый низкий?',
   '["Собир", "Вали", "Али", "Нельзя определить"]', 0),
  ('uz', 'Mashina 100 km ga 8 litr yoqilgʻi sarflaydi. 350 km ga necha litr kerak?',
   '["24", "26", "32", "28"]', 3),
  ('ru', 'Машина расходует 8 литров на 100 км. Сколько литров нужно на 350 км?',
   '["24", "26", "32", "28"]', 3),
  ('uz', 'Mahsulot 200 000 soʻm edi. Avval 20 % arzonladi, keyin yangi narxidan 10 % qimmatladi. Endi necha soʻm?',
   '["180 000", "170 000", "176 000", "160 000"]', 2),
  ('ru', 'Товар стоил 200 000 сум. Сначала подешевел на 20 %, затем подорожал на 10 % от новой цены. Сколько он стоит теперь?',
   '["180 000", "170 000", "176 000", "160 000"]', 2),
  ('uz', 'Barcha yangi ishchilar yoʻriqnomadan oʻtgan. Dilshod yoʻriqnomadan oʻtmagan. Qaysi xulosa aniq toʻgʻri?',
   '["Dilshod yangi ishchi", "Dilshod yangi ishchi emas", "Dilshod eng tajribali ishchi", "Hech qanday xulosa chiqarib boʻlmaydi"]', 1),
  ('ru', 'Все новые работники прошли инструктаж. Дилшод инструктаж не проходил. Какой вывод точно верен?',
   '["Дилшод новый работник", "Дилшод не новый работник", "Дилшод самый опытный работник", "Никакого вывода сделать нельзя"]', 1),
  ('uz', 'Smena 9:40 da boshlandi va 7 soat 45 daqiqa davom etdi. U soat nechada tugadi?',
   '["17:25", "17:15", "16:25", "17:35"]', 0),
  ('ru', 'Смена началась в 9:40 и длилась 7 часов 45 минут. Во сколько она закончилась?',
   '["17:25", "17:15", "16:25", "17:35"]', 0),
  ('uz', 'Navbatchilik tartibi: 1-kuni Anvar, 2-kuni Botir, 3-kuni Jasur, keyin yana shu tartibda. 11-kuni kim navbatchi?',
   '["Anvar", "Aniqlab boʻlmaydi", "Jasur", "Botir"]', 3),
  ('ru', 'Дежурят по очереди: в 1-й день Анвар, во 2-й Ботир, в 3-й Жасур, затем снова по кругу. Кто дежурит в 11-й день?',
   '["Анвар", "Нельзя определить", "Жасур", "Ботир"]', 3),
  ('uz', 'Omborda 480 ta quti bor edi. Ularning 3/8 qismi joʻnatildi. Nechta quti qoldi?',
   '["180", "240", "300", "320"]', 2),
  ('ru', 'На складе было 480 коробок. Отправили 3/8 из них. Сколько коробок осталось?',
   '["180", "240", "300", "320"]', 2),
  ('uz', 'Doʻkonga dushanba 12, seshanba 18, chorshanba 15, payshanba 23 mijoz keldi. Kuniga oʻrtacha nechta mijoz?',
   '["16", "17", "18", "68"]', 1),
  ('ru', 'В магазин пришли: в понедельник 12, во вторник 18, в среду 15, в четверг 23 клиента. Сколько клиентов в среднем за день?',
   '["16", "17", "18", "68"]', 1),
  ('uz', 'Ustaxona soatiga 45 ta buyum ishlab chiqaradi. 6 soatlik ishning 10 % i yaroqsiz chiqdi. Nechta buyum yaroqli?',
   '["243", "255", "260", "270"]', 0),
  ('ru', 'Цех выпускает 45 изделий в час. За 6 часов работы 10 % оказались браком. Сколько изделий годных?',
   '["243", "255", "260", "270"]', 0),
  ('uz', 'Shimolga qarab turibsiz. Avval oʻngga, yana oʻngga, keyin chapga burildingiz. Endi qaysi tomonga qarayapsiz?',
   '["Shimol", "Janub", "Gʻarb", "Sharq"]', 3),
  ('ru', 'Вы стоите лицом на север. Повернули направо, ещё раз направо, затем налево. Куда вы теперь смотрите?',
   '["Север", "Юг", "Запад", "Восток"]', 3),
  ('uz', 'Bugun chorshanba. 10 kundan keyin haftaning qaysi kuni boʻladi?',
   '["Juma", "Yakshanba", "Shanba", "Payshanba"]', 2),
  ('ru', 'Сегодня среда. Какой день недели будет через 10 дней?',
   '["Пятница", "Воскресенье", "Суббота", "Четверг"]', 2),
  ('uz', 'Qoida: harorat 5 darajadan oshsa, mahsulot albatta qaytariladi. Bugun mahsulot qaytarilmadi. Qaysi xulosa aniq toʻgʻri?',
   '["Harorat 5 darajadan oshgan", "Harorat 5 darajadan oshmagan", "Harorat oʻlchanmagan", "Mahsulot buzilgan"]', 1),
  ('ru', 'Правило: если температура выше 5 градусов, товар обязательно возвращают. Сегодня товар не вернули. Какой вывод точно верен?',
   '["Температура была выше 5 градусов", "Температура не была выше 5 градусов", "Температуру не измеряли", "Товар испортился"]', 1),
  ('uz', 'Birinchi nasos bakni 3 soatda, ikkinchisi 6 soatda toʻldiradi. Ikkalasi birga ishlasa, bak necha soatda toʻladi?',
   '["2", "3", "4,5", "9"]', 0),
  ('ru', 'Первый насос наполняет бак за 3 часа, второй за 6 часов. За сколько часов они наполнят бак вместе?',
   '["2", "3", "4,5", "9"]', 0),
  ('uz', 'Navbatda Aziza Nodiradan oldin, Kamola Nodiradan keyin, Zarina esa Azizadan oldin turibdi. Birinchi kim?',
   '["Aziza", "Nodira", "Kamola", "Zarina"]', 3),
  ('ru', 'В очереди Азиза стоит перед Нодирой, Камола после Нодиры, а Зарина перед Азизой. Кто первый?',
   '["Азиза", "Нодира", "Камола", "Зарина"]', 3),
  ('uz', 'Mahsulot 40 000 soʻmga olindi va ustiga 25 % qoʻyib sotildi. Sotuv narxi necha soʻm?',
   '["42 500", "45 000", "50 000", "65 000"]', 2),
  ('ru', 'Товар купили за 40 000 сум и продали с наценкой 25 %. Какая цена продажи?',
   '["42 500", "45 000", "50 000", "65 000"]', 2)
  ) as v(lang, prompt, options, correct);

-- ---------------------------------------------------------------------------
-- Readers: the test's size and time with the reasoning questions, the kinds
-- ---------------------------------------------------------------------------
create or replace function public.screening_tracks_public()
returns table (code text, category_slugs text[], name jsonb, competencies jsonb,
               test_size int, test_minutes int)
language sql
stable
security definer
set search_path = public
as $$
  select t.code, t.category_slugs, t.name,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'key', c -> 'key', 'name', c -> 'name', 'weight', c -> 'weight', 'kind', c -> 'kind')
                  order by ord)
             from jsonb_array_elements(t.competencies) with ordinality as e(c, ord)
         ), '[]'::jsonb),
         t.test_size + t.reasoning_size, t.test_minutes + t.reasoning_size
    from public.screening_tracks t
   where t.is_active
   order by t.code;
$$;

create or replace function public.my_screening(p_application uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.screening_sessions;
begin
  select * into s from public.screening_sessions x where x.application_id = p_application;
  if s.id is null or s.seeker_id is distinct from auth.uid() then
    raise exception 'not authorized';
  end if;
  return jsonb_build_object(
    'status', s.status,
    'lang', s.lang,
    'track', s.track_code,
    'job_id', s.job_id,
    'job_title', (select j.title from public.jobs j where j.id = s.job_id),
    'company_name', (select c.name from public.jobs j
                       join public.companies c on c.id = j.company_id
                      where j.id = s.job_id),
    'expires_at', s.expires_at,
    'test_minutes', (select t.test_minutes + t.reasoning_size from public.screening_tracks t where t.code = s.track_code),
    'test_size', (select t.test_size + t.reasoning_size from public.screening_tracks t where t.code = s.track_code),
    'test', case when s.status = 'testing' then
              jsonb_build_object(
                'deadline', s.test_deadline,
                'items', (select coalesce(jsonb_agg(jsonb_build_object(
                                  'prompt', i -> 'prompt', 'options', i -> 'options')
                                  order by ord), '[]'::jsonb)
                            from jsonb_array_elements(s.test_items) with ordinality as e(i, ord)))
            end,
    'transcript', s.transcript);
end;
$$;

-- As in 0121, with the reasoning questions after the trade's own.
create or replace function public.screening_start(p_application uuid, p_lang text default 'uz')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s       public.screening_sessions := public._my_session(p_application);
  v_lang  text := case when p_lang = 'ru' then 'ru' else 'uz' end;
  v_track public.screening_tracks;
  v_items jsonb;
  v_key   int[];
begin
  if s.status <> 'invited' then
    raise exception 'screening_not_open';
  end if;
  if s.expires_at < now() then
    update public.screening_sessions set status = 'expired', updated_at = now() where id = s.id;
    raise exception 'screening_expired';
  end if;
  select * into v_track from public.screening_tracks t where t.code = s.track_code;

  with bank as (
    select i.*, i.track_code = 'reasoning' as reasoning,
           row_number() over (partition by i.track_code
                              order by (i.lang = v_lang) desc, random()) as n
      from public.screening_test_items i
     where i.track_code in (s.track_code, 'reasoning')
       and i.is_active
       and i.lang in (v_lang, 'uz')
  ), drawn as (
    select b.*, row_number() over (order by b.reasoning, random()) as ord
      from bank b
     where b.n <= case when b.reasoning then v_track.reasoning_size else v_track.test_size end
  )
  select jsonb_agg(jsonb_build_object('id', x.id, 'competency', x.competency,
                                      'prompt', x.prompt, 'options', x.options)
                   order by x.ord),
         array_agg(x.correct order by x.ord)
    into v_items, v_key
    from drawn x;

  if v_items is null then
    raise exception 'no_test_items';
  end if;

  update public.screening_sessions
     set status          = 'testing',
         lang            = v_lang,
         consented_at    = now(),
         test_items      = v_items,
         test_key        = v_key,
         test_started_at = now(),
         test_deadline   = now() + make_interval(mins => v_track.test_minutes + v_track.reasoning_size),
         updated_at      = now()
   where id = s.id;

  return public.my_screening(p_application);
end;
$$;

-- ---------------------------------------------------------------------------
-- What the vacancy requires, and whether the candidate meets it
-- ---------------------------------------------------------------------------
-- Only the structured fields: free text can hold contacts, and the age and
-- sex some vacancies state are not the agent's business.
create or replace function public._job_requirements(p_job uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object('type', r.type, 'value', left(r.value, 80)) order by r.ord, r.value), '[]')
    from (
      select * from (
        select 1 as ord, 'skill' as type, btrim(s) as value
          from public.jobs j, unnest(j.skills_required) s where j.id = p_job and btrim(s) <> ''
        union
        select 2, 'license', string_agg(l, ', ' order by l)
          from public.jobs j, unnest(j.driver_licenses) l where j.id = p_job having count(*) > 0
        union
        select 3, 'language', (l ->> 'code') || coalesce(' ' || nullif(l ->> 'level', ''), '')
          from public.jobs j, jsonb_array_elements(
                 case when jsonb_typeof(j.languages) = 'array' then j.languages else '[]' end) l
         where j.id = p_job and coalesce(l ->> 'code', '') <> ''
        union
        select 4, 'night_shift', 'yes' from public.jobs j where j.id = p_job and j.night_shift
        union
        select 5, 'schedule', j.schedule_pattern from public.jobs j
         where j.id = p_job and j.schedule_pattern in ('6_1', '5_2', '4_4', '2_2')
      ) a order by ord, value limit 10) r;
$$;
revoke all on function public._job_requirements(uuid) from public, anon, authenticated;

create or replace function public.screening_agent_context(p_session uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'session_id', s.id,
    'application_id', s.application_id,
    'seeker_id', s.seeker_id,
    'status', s.status,
    'lang', s.lang,
    'job', jsonb_build_object('id', j.id, 'title', j.title, 'description', j.description),
    'requirements', public._job_requirements(j.id),
    'track', jsonb_build_object(
      'code', t.code,
      'competencies', t.competencies,
      'guide', coalesce(t.interview_guide -> s.lang, t.interview_guide -> 'uz')),
    'test_score', s.test_score,
    'transcript', s.transcript)
    from public.screening_sessions s
    join public.screening_tracks t on t.code = s.track_code
    join public.jobs j on j.id = s.job_id
   where s.id = p_session;
$$;

-- The agent's findings per requirement, handed in just before
-- screening_complete(), which reads them.
create or replace function public.screening_save_fit(p_session uuid, p_fit jsonb) returns void
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if jsonb_typeof(p_fit) is distinct from 'array' or jsonb_array_length(p_fit) > 10 then
    raise exception 'bad_fit';
  end if;
  update public.screening_sessions s
     set fit = (select coalesce(jsonb_agg(jsonb_build_object(
                  'type', left(f ->> 'type', 20), 'value', left(f ->> 'value', 80),
                  'met', case when f ->> 'met' in ('yes', 'partly', 'no') then f ->> 'met' else 'unknown' end,
                  'evidence', left(coalesce(f ->> 'evidence', ''), 400)) order by ord), '[]')
                  from jsonb_array_elements(p_fit) with ordinality as e(f, ord)),
         updated_at = now()
   where s.id = p_session and s.status in ('interview', 'scoring');
  if not found then raise exception 'screening_not_open'; end if;
end $$;
revoke all on function public.screening_save_fit(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.screening_save_fit(uuid, jsonb) to service_role;

-- The recommendation follows the numbers (0121), except that somebody who does
-- not meet a stated requirement is not "strong". Runs on the completing
-- update, so every path to `completed` keeps the one rule.
create or replace function public.trg_screening_fit_cap() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  if new.recommendation = 'strong'
     and exists (select 1 from jsonb_array_elements(coalesce(new.fit, '[]')) f where f ->> 'met' = 'no') then
    new.recommendation := 'consider';
  end if;
  return new;
end $$;
revoke all on function public.trg_screening_fit_cap() from public, anon, authenticated;
create trigger trg_screening_fit_cap
  before update of recommendation on public.screening_sessions
  for each row execute function public.trg_screening_fit_cap();

create or replace function public.screening_detail(p_application uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.screening_sessions;
begin
  select * into s from public.screening_sessions x where x.application_id = p_application;
  if s.id is null or public._job_owner(s.job_id) is distinct from auth.uid() then
    raise exception 'not authorized';
  end if;
  return jsonb_build_object(
    'status', s.status,
    'lang', s.lang,
    'track', s.track_code,
    'test', (select coalesce(jsonb_agg(jsonb_build_object(
                       'prompt', i -> 'prompt',
                       'options', i -> 'options',
                       'competency', i -> 'competency',
                       'correct', s.test_key[ord],
                       'answer', s.test_answers[ord]) order by ord), '[]'::jsonb)
               from jsonb_array_elements(s.test_items) with ordinality as e(i, ord)),
    'test_score', s.test_score,
    'transcript', s.transcript,
    'scores', s.scores,
    'fit', coalesce(s.fit, '[]'::jsonb),
    'interview_score', s.interview_score,
    'overall', s.overall,
    'recommendation', s.recommendation,
    'summary', s.summary,
    'flags', to_jsonb(s.flags));
end;
$$;
