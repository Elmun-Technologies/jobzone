import type { JobQuery } from "@/lib/data/types";
import { slugify } from "@/lib/slug";

/**
 * Collections — the cross-trade lists people search for by a condition, not
 * a trade: "tajribasiz ish", "yarim stavka ish", "ayollar uchun ish",
 * "работа вахтой". Each one is a public landing at /toplam/[slug] (and
 * /toplam/[slug]/[region]) over a filter the posting forms already fill, so
 * a vacancy shows up in its collections the moment it is published, like it
 * does under its trade (invariant #3).
 *
 * Before these pages the same lists lived only behind /jobs?… query
 * strings, whose canonical is plain /jobs: a search engine never indexed
 * them as pages of their own.
 *
 * Slugs are Uzbek Latin in every locale — the way Uzbek speakers type the
 * query, and one URL per collection keeps the hreflang set simple. Copy is
 * per locale and written for each collection, so 8 pages don't read as one
 * template to a search engine.
 */

export type CollectionSlug =
  | "tajribasiz"
  | "yarim-stavka"
  | "ayollar-uchun"
  | "tungi-smena"
  | "vahta"
  | "rasmiy-ish"
  | "masofaviy"
  | "imkoniyati-cheklanganlar-uchun";

interface CollectionCopy {
  /** Short name, e.g. for a chip: "Tajribasiz". */
  name: string;
  /** H1 / page name, country-wide. */
  title: string;
  /** H1 in a place: {city} is the place's name, {cityIn} its locative. */
  titleIn: string;
  /** Meta description and CollectionPage description. */
  summary: string;
  /** Visible intro under the H1. */
  intro: string;
  /** Three questions people ask about this kind of work, answered. */
  faq: { question: string; answer: string }[];
}

export interface Collection {
  slug: CollectionSlug;
  /** The filter over the open feed (non-daily, like the trade landings). */
  query: JobQuery;
  /** The same filter as /jobs query parameters, for "see all". */
  jobsParams: string;
  copy: Record<"uz" | "ru" | "en", CollectionCopy>;
}

export const COLLECTIONS: readonly Collection[] = [
  {
    slug: "tajribasiz",
    query: { experienceLevel: "entry" },
    jobsParams: "experienceLevel=entry",
    copy: {
      uz: {
        name: "Tajribasiz",
        title: "Tajribasiz ish — Oʻzbekiston boʻylab vakansiyalar",
        titleIn: "{city}da tajribasiz ish",
        summary:
          "Tajriba talab qilinmaydigan ochiq vakansiyalar: sotuvchi, kuryer, ofitsiant, omborchi va boshqa kasblar. Maosh va jadval eʼlonning oʻzida, ariza bepul.",
        intro:
          "Ish beruvchi tajriba soʻramaydigan va oʻrgatib olishga tayyor boʻlgan vakansiyalar. Birinchi ishni yoki yangi kasbni shu yerdan boshlang.",
        faq: [
          {
            question: "Tajribasiz qanday ish topsa boʻladi?",
            answer:
              "Savdo, umumiy ovqatlanish, yetkazib berish, ombor va ishlab chiqarishda tajribasiz ishchilar koʻp olinadi. Bu sahifada faqat ish beruvchi tajriba talab qilmagan vakansiyalar chiqadi.",
          },
          {
            question: "Tajribasiz ishga rezyume kerakmi?",
            answer:
              "Shart emas, lekin qisqa rezyume tanlovda yordam beradi. Yollaʼda rezyumeni bir necha daqiqada bepul tuzish mumkin: oʻqish, koʻnikmalar va qachon ishlay olishingizni yozing.",
          },
          {
            question: "Tajribasiz ishda maosh qancha?",
            answer:
              "Maosh kasb va shaharga bogʻliq. Har bir eʼlonda ish beruvchi koʻrsatgan maosh yozilgan, sahifadagi qisqa faktlarda esa shu vakansiyalarning odatiy maosh oraligʻi bor.",
          },
        ],
      },
      ru: {
        name: "Без опыта",
        title: "Работа без опыта в Узбекистане",
        titleIn: "Работа без опыта в {cityIn}",
        summary:
          "Открытые вакансии без опыта работы: продавец, курьер, официант, кладовщик и другие профессии. Зарплата и график указаны в объявлении, отклик бесплатный.",
        intro:
          "Вакансии, где работодатель не требует опыта и готов обучить. Первая работа или новая профессия — начните отсюда.",
        faq: [
          {
            question: "Какую работу можно найти без опыта?",
            answer:
              "Без опыта чаще всего берут в торговлю, общепит, доставку, склады и на производство. На этой странице только вакансии, где работодатель не требует опыта.",
          },
          {
            question: "Нужно ли резюме для работы без опыта?",
            answer:
              "Не обязательно, но короткое резюме помогает. На Yolla его можно бесплатно составить за несколько минут: укажите учёбу, навыки и когда готовы работать.",
          },
          {
            question: "Сколько платят без опыта?",
            answer:
              "Зарплата зависит от профессии и города. В каждом объявлении указана зарплата от работодателя, а в кратких фактах страницы — обычный диапазон по этим вакансиям.",
          },
        ],
      },
      en: {
        name: "No experience",
        title: "Jobs with no experience in Uzbekistan",
        titleIn: "No-experience jobs in {city}",
        summary:
          "Open vacancies that need no experience: shop assistant, courier, waiter, warehouse worker and more. Pay and schedule are in each listing; applying is free.",
        intro:
          "Vacancies where the employer asks for no experience and will train you. Start a first job or a new trade here.",
        faq: [
          {
            question: "What jobs can I get with no experience?",
            answer:
              "Retail, food service, delivery, warehouses and factories hire the most people without experience. This page lists only vacancies whose employer asks for none.",
          },
          {
            question: "Do I need a résumé for a no-experience job?",
            answer:
              "Not always, but a short one helps. On Yolla you can make one for free in a few minutes: add your studies, skills and when you can work.",
          },
          {
            question: "How much do no-experience jobs pay?",
            answer:
              "Pay depends on the trade and the city. Every listing shows the employer's pay, and the page's quick facts show the usual range across these vacancies.",
          },
        ],
      },
    },
  },
  {
    slug: "yarim-stavka",
    query: { jobType: "part_time" },
    jobsParams: "jobType=part_time",
    copy: {
      uz: {
        name: "Yarim stavka",
        title: "Yarim stavka ish — qoʻshimcha daromad uchun vakansiyalar",
        titleIn: "{city}da yarim stavka ish",
        summary:
          "Toʻliq boʻlmagan kunlik ish: talabalar, ona-ayollar va qoʻshimcha daromad izlayotganlar uchun yarim stavka vakansiyalar. Jadval va maosh eʼlonda.",
        intro:
          "Kuniga bir necha soat yoki haftada bir necha kun ishlash mumkin boʻlgan vakansiyalar. Oʻqish yoki asosiy ish bilan birga olib borish uchun qulay.",
        faq: [
          {
            question: "Yarim stavka ish nima?",
            answer:
              "Bu toʻliq ish kunidan qisqa ish: odatda kuniga 4–6 soat yoki haftada bir necha kun. Aniq jadval har bir eʼlonda yozilgan.",
          },
          {
            question: "Talaba yarim stavka ishlashi mumkinmi?",
            answer:
              "Ha, koʻp ish beruvchilar talabalarni kechki yoki dam olish kunlari smenalariga oladi. Arizada qaysi kunlari va soatlarda boʻshligingizni yozing.",
          },
          {
            question: "Yarim stavkada maosh qanday hisoblanadi?",
            answer:
              "Baʼzi ish beruvchilar oylik, baʼzilari soatlik yoki smena uchun toʻlaydi. Bu eʼlonning maosh qatorida koʻrsatiladi.",
          },
        ],
      },
      ru: {
        name: "Неполный день",
        title: "Работа на неполный день и подработка",
        titleIn: "Подработка и неполный день в {cityIn}",
        summary:
          "Вакансии с неполным рабочим днём: для студентов, мам и всех, кто ищет подработку. График и зарплата указаны в объявлении.",
        intro:
          "Работа на несколько часов в день или несколько дней в неделю. Удобно совмещать с учёбой или основной работой.",
        faq: [
          {
            question: "Что такое работа на неполный день?",
            answer:
              "Это рабочий день короче полного: обычно 4–6 часов или несколько дней в неделю. Точный график указан в каждом объявлении.",
          },
          {
            question: "Может ли студент работать на полставки?",
            answer:
              "Да, многие работодатели берут студентов на вечерние смены или выходные. В отклике укажите, в какие дни и часы вы свободны.",
          },
          {
            question: "Как платят за неполный день?",
            answer:
              "Кто-то платит оклад, кто-то — за час или смену. Это указано в строке зарплаты объявления.",
          },
        ],
      },
      en: {
        name: "Part-time",
        title: "Part-time jobs in Uzbekistan",
        titleIn: "Part-time jobs in {city}",
        summary:
          "Part-time vacancies for students, parents and anyone looking for extra income. Schedule and pay are in each listing.",
        intro:
          "Work a few hours a day or a few days a week. Easy to combine with studies or a main job.",
        faq: [
          {
            question: "What counts as part-time work?",
            answer:
              "Shorter than a full working day: usually 4–6 hours or a few days a week. Each listing gives its exact schedule.",
          },
          {
            question: "Can students work part-time?",
            answer:
              "Yes, many employers hire students for evening or weekend shifts. Say in your application which days and hours you are free.",
          },
          {
            question: "How is part-time work paid?",
            answer:
              "Some employers pay a monthly wage, others by the hour or the shift. The listing's pay line says which.",
          },
        ],
      },
    },
  },
  {
    slug: "ayollar-uchun",
    query: { womenFriendly: true },
    jobsParams: "women=1",
    copy: {
      uz: {
        name: "Ayollar uchun",
        title: "Ayollar uchun ish — qulay vakansiyalar",
        titleIn: "{city}da ayollar uchun ish",
        summary:
          "Ish beruvchi ayollar uchun qulay deb belgilagan vakansiyalar: savdo, taʼlim, tibbiyot, tikuvchilik, ofis va boshqa sohalar. Maosh va jadval eʼlonda.",
        intro:
          "Ish beruvchi ayollar uchun mos deb belgilagan vakansiyalar. Jadval, manzil va sharoit har bir eʼlonda yozilgan, xaritada uyingizga yaqinini tanlang.",
        faq: [
          {
            question: "Ayollar uchun qanday ishlar bor?",
            answer:
              "Koʻpincha savdo, tikuvchilik, taʼlim, tibbiyot, goʻzallik saloni, kassir va ofis ishlari. Bu sahifada ish beruvchining oʻzi ayollar uchun qulay deb belgilagan vakansiyalar chiqadi.",
          },
          {
            question: "Uyga yaqin ishni qanday topaman?",
            answer:
              "Yollaʼdagi xaritada vakansiyalar manzili bilan koʻrinadi. Uyingiz joyini tanlang va yaqin ishlarni masofa boʻyicha saralang.",
          },
          {
            question: "Yarim kunlik ish ham bormi?",
            answer:
              "Ha, yarim stavka vakansiyalar alohida toʻplamda bor. Ish jadvali har bir eʼlonda koʻrsatilgan.",
          },
        ],
      },
      ru: {
        name: "Для женщин",
        title: "Работа для женщин в Узбекистане",
        titleIn: "Работа для женщин в {cityIn}",
        summary:
          "Вакансии, которые работодатель отметил как подходящие для женщин: торговля, образование, медицина, швейное производство, офис и другие сферы.",
        intro:
          "Вакансии, которые работодатель отметил как подходящие для женщин. График, адрес и условия — в каждом объявлении, а на карте можно выбрать работу рядом с домом.",
        faq: [
          {
            question: "Какая работа есть для женщин?",
            answer:
              "Чаще всего это торговля, швейное производство, образование, медицина, салоны красоты, кассиры и офис. Здесь только вакансии, которые работодатель сам отметил как подходящие для женщин.",
          },
          {
            question: "Как найти работу рядом с домом?",
            answer:
              "На карте Yolla вакансии показаны с адресом. Укажите, где живёте, и отсортируйте работу по расстоянию.",
          },
          {
            question: "Есть ли работа на неполный день?",
            answer:
              "Да, вакансии на неполный день собраны в отдельной подборке. График указан в каждом объявлении.",
          },
        ],
      },
      en: {
        name: "Women-friendly",
        title: "Women-friendly jobs in Uzbekistan",
        titleIn: "Women-friendly jobs in {city}",
        summary:
          "Vacancies the employer marked as women-friendly: retail, education, healthcare, garment work, office jobs and more.",
        intro:
          "Vacancies the employer marked as suitable for women. Schedule, address and conditions are in each listing, and the map shows the ones near home.",
        faq: [
          {
            question: "Which jobs are listed for women?",
            answer:
              "Most often retail, garment work, education, healthcare, beauty salons, cashiers and office roles. This page lists only vacancies the employer marked women-friendly.",
          },
          {
            question: "How do I find a job near home?",
            answer:
              "Yolla's map shows each vacancy at its address. Set where you live and sort the jobs by distance.",
          },
          {
            question: "Are there part-time jobs too?",
            answer:
              "Yes, part-time vacancies have a collection of their own. Each listing states its schedule.",
          },
        ],
      },
    },
  },
  {
    slug: "tungi-smena",
    query: { nightShift: true },
    jobsParams: "night=1",
    copy: {
      uz: {
        name: "Tungi smena",
        title: "Tungi smena ish — kechasi ishlash uchun vakansiyalar",
        titleIn: "{city}da tungi smena ish",
        summary:
          "Tungi smenasi bor vakansiyalar: qoʻriqchi, omborchi, ishlab chiqarish, kafe va yetkazib berish. Smena jadvali va maosh eʼlonning oʻzida.",
        intro:
          "Ish beruvchi tungi smena borligini koʻrsatgan vakansiyalar. Kunduzi oʻqiydigan yoki boshqa ishi borlar uchun qulay.",
        faq: [
          {
            question: "Qaysi ishlarda tungi smena koʻp?",
            answer:
              "Qoʻriqlash, ombor, ishlab chiqarish, 24 soat ishlaydigan doʻkon va kafe, taksi va yetkazib berishda. Bu sahifada tungi smenasi borligi aniq yozilgan vakansiyalar.",
          },
          {
            question: "Tungi smena uchun koʻproq toʻlanadimi?",
            answer:
              "Mehnat kodeksi tungi ish uchun oshirilgan haq toʻlashni nazarda tutadi. Aniq maosh eʼlonda yozilgan, suhbatda tungi soatlar qanday toʻlanishini soʻrang.",
          },
          {
            question: "Smena jadvali qanday boʻladi?",
            answer:
              "Koʻpincha 2/2, 4/4 yoki kun-tun almashib ishlash. Jadval har bir eʼlonning ish sharoiti qismida koʻrsatilgan.",
          },
        ],
      },
      ru: {
        name: "Ночная смена",
        title: "Работа в ночную смену",
        titleIn: "Работа в ночную смену в {cityIn}",
        summary:
          "Вакансии с ночными сменами: охрана, склад, производство, кафе и доставка. График смен и зарплата указаны в объявлении.",
        intro:
          "Вакансии, где работодатель указал ночные смены. Подходит тем, кто учится днём или работает в другом месте.",
        faq: [
          {
            question: "Где чаще всего есть ночные смены?",
            answer:
              "В охране, на складах, производстве, в круглосуточных магазинах и кафе, такси и доставке. Здесь только вакансии, где ночные смены указаны явно.",
          },
          {
            question: "Платят ли за ночные смены больше?",
            answer:
              "Трудовой кодекс предусматривает повышенную оплату ночной работы. Точная зарплата указана в объявлении, на собеседовании уточните, как оплачиваются ночные часы.",
          },
          {
            question: "Какой бывает график смен?",
            answer:
              "Чаще всего 2/2, 4/4 или чередование дневных и ночных смен. График указан в условиях каждого объявления.",
          },
        ],
      },
      en: {
        name: "Night shift",
        title: "Night-shift jobs in Uzbekistan",
        titleIn: "Night-shift jobs in {city}",
        summary:
          "Vacancies with night shifts: security, warehouses, factories, cafés and delivery. Shift schedule and pay are in each listing.",
        intro:
          "Vacancies where the employer states night shifts. A fit for people who study by day or have another job.",
        faq: [
          {
            question: "Which jobs have night shifts most often?",
            answer:
              "Security, warehouses, factories, 24-hour shops and cafés, taxis and delivery. This page lists only vacancies that state night shifts.",
          },
          {
            question: "Is night work paid more?",
            answer:
              "Uzbekistan's Labour Code provides for higher pay for night work. Each listing shows its pay; ask at the interview how night hours are paid.",
          },
          {
            question: "What do shift schedules look like?",
            answer:
              "Usually 2/2, 4/4 or alternating day and night shifts. Each listing gives its schedule under working conditions.",
          },
        ],
      },
    },
  },
  {
    slug: "vahta",
    query: { jobType: "rotational" },
    jobsParams: "jobType=rotational",
    copy: {
      uz: {
        name: "Vahta",
        title: "Vahta ishi — yotoqxona va ovqat bilan vakansiyalar",
        titleIn: "{city}da vahta ishi",
        summary:
          "Vahta usulidagi ish: qurilish, konchilik, neft-gaz va ishlab chiqarish obyektlarida. Muddat, yotoqxona, ovqat va maosh eʼlonda koʻrsatilgan.",
        intro:
          "Bir necha hafta obyektda ishlab, keyin dam olinadigan vahta vakansiyalari. Ish muddati, yashash joyi va yoʻl xarajatlarini eʼlondan tekshiring.",
        faq: [
          {
            question: "Vahta ishi nima?",
            answer:
              "Ishchi uyidan uzoqdagi obyektda belgilangan muddat (masalan 15/15 yoki 30/30 kun) ishlaydi, keyin dam oladi. Yashash va ovqat odatda ish beruvchi hisobidan.",
          },
          {
            question: "Vahtaga ketishdan oldin nimani tekshirish kerak?",
            answer:
              "Ish beruvchi kompaniyasini, shartnomani, maosh qachon toʻlanishini va yoʻl kimning hisobidan ekanini. Hech qachon ishga joylashish uchun oldindan pul toʻlamang va pasportingizni topshirmang.",
          },
          {
            question: "Vahta ishida maosh qancha?",
            answer:
              "Maosh obyekt va kasbga bogʻliq, koʻpincha oddiy ishdan yuqori. Har bir eʼlonda ish beruvchi koʻrsatgan miqdor yozilgan.",
          },
        ],
      },
      ru: {
        name: "Вахта",
        title: "Работа вахтой — вакансии с проживанием и питанием",
        titleIn: "Работа вахтой в {cityIn}",
        summary:
          "Вахтовая работа на стройках, рудниках, нефтегазовых и производственных объектах. Срок вахты, проживание, питание и зарплата указаны в объявлении.",
        intro:
          "Вакансии вахтовым методом: несколько недель на объекте, затем отдых. Проверьте в объявлении срок вахты, проживание и оплату дороги.",
        faq: [
          {
            question: "Что такое работа вахтой?",
            answer:
              "Работник живёт и работает на удалённом объекте установленный срок (например, 15/15 или 30/30 дней), затем отдыхает. Проживание и питание обычно за счёт работодателя.",
          },
          {
            question: "Что проверить перед вахтой?",
            answer:
              "Компанию работодателя, договор, сроки выплаты зарплаты и кто оплачивает дорогу. Никогда не платите за трудоустройство и не отдавайте паспорт.",
          },
          {
            question: "Сколько платят на вахте?",
            answer:
              "Зависит от объекта и профессии, обычно выше, чем на обычной работе. В каждом объявлении указана сумма от работодателя.",
          },
        ],
      },
      en: {
        name: "Rotational",
        title: "Rotational (vakhta) jobs in Uzbekistan",
        titleIn: "Rotational jobs in {city}",
        summary:
          "Rotational work at construction, mining, oil-and-gas and factory sites. Rotation length, housing, meals and pay are in each listing.",
        intro:
          "Vacancies worked in rotations: several weeks on site, then time off. Check each listing for the rotation, housing and travel costs.",
        faq: [
          {
            question: "What is rotational work?",
            answer:
              "You live and work at a remote site for a set period (15/15 or 30/30 days, say), then rest. Housing and meals are usually paid by the employer.",
          },
          {
            question: "What should I check before going?",
            answer:
              "The employer's company, the contract, when wages are paid and who pays for travel. Never pay to be hired and never hand over your passport.",
          },
          {
            question: "How much do rotational jobs pay?",
            answer:
              "It depends on the site and the trade, and is often more than regular work. Each listing shows the employer's pay.",
          },
        ],
      },
    },
  },
  {
    slug: "rasmiy-ish",
    query: { formal: true },
    jobsParams: "formal=1",
    copy: {
      uz: {
        name: "Rasmiy ish",
        title: "Rasmiy ish — mehnat shartnomasi bilan vakansiyalar",
        titleIn: "{city}da rasmiy ish",
        summary:
          "Mehnat shartnomasi bilan rasmiy ishga olinadigan vakansiyalar: ish staji, taʼtil puli va ijtimoiy kafolatlar bilan. Maosh va jadval eʼlonda.",
        intro:
          "Ish beruvchi mehnat shartnomasi bilan rasmiylashtirishini koʻrsatgan vakansiyalar. Staj, taʼtil va kasallik varaqasi qonun boʻyicha.",
        faq: [
          {
            question: "Rasmiy ishning afzalligi nima?",
            answer:
              "Mehnat shartnomasi ish stajini, haq toʻlanadigan taʼtilni, kasallik varaqasini va pensiya badallarini kafolatlaydi. Bank kredit va vizaga ham rasmiy daromad soʻraydi.",
          },
          {
            question: "Rasmiy ish ekanini qanday bilaman?",
            answer:
              "Bu sahifada ish beruvchi mehnat shartnomasini belgilagan vakansiyalar. Ishga kirishda shartnoma nusxasini oling va u my.gov.uz dagi mehnat daftarchangizda koʻrinishini tekshiring.",
          },
          {
            question: "GPH shartnoma ham rasmiy hisoblanadimi?",
            answer:
              "Fuqarolik-huquqiy shartnoma (GPH) ham qonuniy, lekin u mehnat shartnomasi bermaydigan kafolatlarni bermaydi. Bu toʻplamda faqat mehnat shartnomasi bilan ishlar.",
          },
        ],
      },
      ru: {
        name: "Официально",
        title: "Официальная работа с трудовым договором",
        titleIn: "Официальная работа в {cityIn}",
        summary:
          "Вакансии с официальным трудоустройством по трудовому договору: стаж, оплачиваемый отпуск и социальные гарантии. Зарплата и график в объявлении.",
        intro:
          "Вакансии, где работодатель указал оформление по трудовому договору. Стаж, отпуск и больничный — по закону.",
        faq: [
          {
            question: "Чем хороша официальная работа?",
            answer:
              "Трудовой договор гарантирует стаж, оплачиваемый отпуск, больничный и пенсионные отчисления. Официальный доход нужен и для кредита, и для визы.",
          },
          {
            question: "Как убедиться, что работа официальная?",
            answer:
              "Здесь только вакансии, где работодатель указал трудовой договор. При трудоустройстве возьмите копию договора и проверьте запись в электронной трудовой книжке на my.gov.uz.",
          },
          {
            question: "Договор ГПХ — это официально?",
            answer:
              "Договор ГПХ законен, но не даёт гарантий трудового договора. В эту подборку входят только вакансии с трудовым договором.",
          },
        ],
      },
      en: {
        name: "Official contract",
        title: "Jobs with an official employment contract",
        titleIn: "Official jobs in {city}",
        summary:
          "Vacancies hired on an employment contract: recorded service, paid leave and social guarantees. Pay and schedule are in each listing.",
        intro:
          "Vacancies where the employer states an employment contract. Service record, leave and sick pay follow the law.",
        faq: [
          {
            question: "Why choose an official job?",
            answer:
              "An employment contract guarantees your service record, paid leave, sick pay and pension contributions. Banks and visa offices ask for official income too.",
          },
          {
            question: "How do I know a job is official?",
            answer:
              "This page lists only vacancies whose employer states an employment contract. When hired, keep a copy and check the record in your e-labour book on my.gov.uz.",
          },
          {
            question: "Is a civil-law (GPH) contract official?",
            answer:
              "It is legal, but it does not give the guarantees of an employment contract. This collection lists employment-contract jobs only.",
          },
        ],
      },
    },
  },
  {
    slug: "masofaviy",
    query: { workingModel: "remote" },
    jobsParams: "workingModel=remote",
    copy: {
      uz: {
        name: "Masofaviy",
        title: "Masofaviy ish — uydan ishlash uchun vakansiyalar",
        titleIn: "{city}da masofaviy ish",
        summary:
          "Uydan yoki istalgan joydan bajariladigan ishlar: operator, sotuv menejeri, SMM, dizayn, dasturlash va boshqalar. Maosh va shartlar eʼlonda.",
        intro:
          "Ofisga bormasdan bajariladigan vakansiyalar. Ish vaqti, aloqa va toʻlov qanday boʻlishini har bir eʼlondan tekshiring.",
        faq: [
          {
            question: "Uydan qanday ish qilsa boʻladi?",
            answer:
              "Call-markaz operatori, onlayn sotuv, SMM, kontent, dizayn, buxgalteriya va IT ishlari koʻproq masofadan bajariladi.",
          },
          {
            question:
              "Masofaviy ishda aldanib qolmaslik uchun nima qilish kerak?",
            answer:
              "Ishga olish uchun oldindan pul toʻlamang, karta maʼlumotlari va SMS kodlarni bermang. Kompaniyani tekshiring; Yolla shubhali eʼlonlarni avtomatik belgilaydi.",
          },
          {
            question: "Masofaviy ishga nima kerak?",
            answer:
              "Odatda kompyuter yoki smartfon, barqaror internet va ish soatlarida aloqada boʻlish. Talablar eʼlonning oʻzida yozilgan.",
          },
        ],
      },
      ru: {
        name: "Удалённо",
        title: "Удалённая работа из дома",
        titleIn: "Удалённая работа в {cityIn}",
        summary:
          "Работа из дома или из любого места: оператор, менеджер по продажам, SMM, дизайн, программирование и другое. Зарплата и условия в объявлении.",
        intro:
          "Вакансии без поездок в офис. Проверьте в объявлении рабочее время, связь и порядок оплаты.",
        faq: [
          {
            question: "Какую работу можно делать из дома?",
            answer:
              "Чаще всего удалённо работают операторы колл-центра, менеджеры онлайн-продаж, SMM, контент, дизайн, бухгалтерия и IT.",
          },
          {
            question: "Как не попасть на мошенников?",
            answer:
              "Не платите за трудоустройство, не сообщайте данные карты и коды из СМС. Проверьте компанию; Yolla автоматически отмечает подозрительные объявления.",
          },
          {
            question: "Что нужно для удалённой работы?",
            answer:
              "Обычно компьютер или смартфон, стабильный интернет и связь в рабочие часы. Требования указаны в объявлении.",
          },
        ],
      },
      en: {
        name: "Remote",
        title: "Remote jobs you can do from home",
        titleIn: "Remote jobs in {city}",
        summary:
          "Work from home or anywhere: call-centre operator, sales manager, SMM, design, programming and more. Pay and terms are in each listing.",
        intro:
          "Vacancies with no commute to an office. Check each listing for hours, how you stay in touch and how you are paid.",
        faq: [
          {
            question: "What work can I do from home?",
            answer:
              "Call-centre operators, online sales, SMM, content, design, accounting and IT are the most common remote roles.",
          },
          {
            question: "How do I avoid remote-job scams?",
            answer:
              "Never pay to be hired and never share card details or SMS codes. Check the company; Yolla flags suspicious listings automatically.",
          },
          {
            question: "What do I need for remote work?",
            answer:
              "Usually a computer or smartphone, a stable connection and being reachable during working hours. Each listing gives its requirements.",
          },
        ],
      },
    },
  },
  {
    slug: "imkoniyati-cheklanganlar-uchun",
    query: { disabilityFriendly: true },
    jobsParams: "disability=1",
    copy: {
      uz: {
        name: "Imkoniyati cheklanganlar uchun",
        title: "Imkoniyati cheklangan insonlar uchun ish",
        titleIn: "{city}da imkoniyati cheklanganlar uchun ish",
        summary:
          "Ish beruvchi imkoniyati cheklangan insonlar uchun mos deb belgilagan vakansiyalar. Ish sharoiti, jadval va maosh eʼlonda yozilgan.",
        intro:
          "Ish beruvchi imkoniyati cheklangan nomzodlarni kutayotganini koʻrsatgan vakansiyalar. Ish joyi sharoitini eʼlondan yoki ish beruvchidan aniqlang.",
        faq: [
          {
            question: "Bu sahifada qanday vakansiyalar bor?",
            answer:
              "Faqat ish beruvchining oʻzi imkoniyati cheklangan insonlar uchun mos deb belgilagan vakansiyalar.",
          },
          {
            question: "Ish joyi sharoitini qanday bilaman?",
            answer:
              "Eʼlondagi ish sharoiti qismini oʻqing va arizada yoki suhbatda kerakli sharoitlarni ochiq soʻrang: kirish joyi, jadval, uydan ishlash imkoni.",
          },
          {
            question: "Ariza berish qanday?",
            answer:
              "Boshqa vakansiyalar kabi: rezyume bilan bir necha bosishda, roʻyxatdan oʻtish faqat oxirgi qadamda soʻraladi.",
          },
        ],
      },
      ru: {
        name: "Для людей с инвалидностью",
        title: "Работа для людей с инвалидностью",
        titleIn: "Работа для людей с инвалидностью в {cityIn}",
        summary:
          "Вакансии, которые работодатель отметил как подходящие для людей с инвалидностью. Условия, график и зарплата указаны в объявлении.",
        intro:
          "Вакансии, где работодатель указал, что ждёт кандидатов с инвалидностью. Условия на рабочем месте уточните в объявлении или у работодателя.",
        faq: [
          {
            question: "Какие вакансии на этой странице?",
            answer:
              "Только вакансии, которые работодатель сам отметил как подходящие для людей с инвалидностью.",
          },
          {
            question: "Как узнать условия на рабочем месте?",
            answer:
              "Прочитайте условия работы в объявлении и прямо спросите о нужном в отклике или на собеседовании: доступ, график, возможность работать из дома.",
          },
          {
            question: "Как откликнуться?",
            answer:
              "Как на любую вакансию: резюме в несколько нажатий, вход нужен только на последнем шаге.",
          },
        ],
      },
      en: {
        name: "Disability-friendly",
        title: "Disability-friendly jobs in Uzbekistan",
        titleIn: "Disability-friendly jobs in {city}",
        summary:
          "Vacancies the employer marked as suitable for people with disabilities. Conditions, schedule and pay are in each listing.",
        intro:
          "Vacancies whose employer welcomes candidates with disabilities. Check the workplace conditions in the listing or with the employer.",
        faq: [
          {
            question: "Which vacancies are on this page?",
            answer:
              "Only vacancies the employer itself marked as suitable for people with disabilities.",
          },
          {
            question: "How do I learn about the workplace?",
            answer:
              "Read the listing's working conditions and ask plainly in your application or interview about what you need: access, schedule, working from home.",
          },
          {
            question: "How do I apply?",
            answer:
              "Like any vacancy: a résumé in a few taps, with sign-in asked only at the last step.",
          },
        ],
      },
    },
  },
];

const BY_SLUG = new Map(COLLECTIONS.map((c) => [c.slug, c]));

export function collectionBySlug(slug: string): Collection | null {
  return BY_SLUG.get(slug as CollectionSlug) ?? null;
}

/** Path of a collection page, country-wide or in one region. */
export function collectionPath(slug: string, region?: string | null): string {
  return region ? `toplam/${slug}/${slugify(region)}` : `toplam/${slug}`;
}

/** A collection's copy in the page's language (Uzbek for any other). */
export function collectionCopy(
  collection: Collection,
  locale: string,
): CollectionCopy {
  return (
    collection.copy[locale as keyof Collection["copy"]] ?? collection.copy.uz
  );
}

/** The place-scoped H1: fills {city} and {cityIn}. */
export function collectionTitleIn(
  copy: CollectionCopy,
  place: { name: string; in: string },
): string {
  return copy.titleIn
    .replace("{cityIn}", place.in)
    .replace("{city}", place.name);
}

/** The home page's quick picks, each one a collection. */
export type QuickKey =
  "noExperience" | "partTime" | "formal" | "women" | "night" | "rotational";

export const QUICK_COLLECTIONS: { key: QuickKey; slug: CollectionSlug }[] = [
  { key: "noExperience", slug: "tajribasiz" },
  { key: "partTime", slug: "yarim-stavka" },
  { key: "formal", slug: "rasmiy-ish" },
  { key: "women", slug: "ayollar-uchun" },
  { key: "night", slug: "tungi-smena" },
  { key: "rotational", slug: "vahta" },
];
