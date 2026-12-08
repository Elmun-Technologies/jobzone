/**
 * A short guide to each trade, shown on its landing page (/ish/[category]).
 *
 * Every trade landing used to carry the same templated paragraph with only
 * the trade's name swapped in, which search engines read as thin, near-
 * duplicate content. These are written per trade and per language: what the
 * work is, the positions it usually covers, and what to put in an
 * application. Uzbek is written first, not translated.
 *
 * Only general, durable facts: no salaries (those come from live vacancies on
 * the same page), no dates, no legal claims that could go stale. Keyed by the
 * seed slug, the same keys as `CATEGORY_LABELS`; a trade added later in the
 * CMS simply has no guide and the page keeps its generic text.
 */
export type TradeGuide = {
  /** One or two sentences; also the page's meta description. */
  summary: string;
  /** Positions the trade usually covers. */
  roles: string[];
  /** What to put in an application. */
  tips: string[];
};

type Loc = "uz" | "ru" | "en";

const GUIDES: Record<string, Record<Loc, TradeGuide>> = {
  engineering: {
    uz: {
      summary:
        "Dasturiy taʼminot va IT boʻyicha ishlar: ilova va saytlar yaratish, ularni sinash, serverlar va tarmoqlarni ishlatib turish.",
      roles: [
        "Backend dasturchi",
        "Frontend dasturchi",
        "Mobil dasturchi",
        "QA (sinovchi) muhandis",
        "DevOps muhandis",
        "Tizim administratori",
      ],
      tips: [
        "Qaysi til va texnologiyalarni bilishingizni aniq yozing.",
        "Oʻzingiz qilgan loyihalarga havola qoʻshing: GitHub, ilova yoki sayt.",
        "Jamoada ishlaganmisiz, masofadan ishlay olasizmi, buni ham koʻrsating.",
      ],
    },
    ru: {
      summary:
        "Работа в разработке и IT: создание и тестирование приложений и сайтов, поддержка серверов и сетей.",
      roles: [
        "Backend-разработчик",
        "Frontend-разработчик",
        "Мобильный разработчик",
        "QA-инженер (тестировщик)",
        "DevOps-инженер",
        "Системный администратор",
      ],
      tips: [
        "Перечислите языки и технологии, с которыми работаете.",
        "Добавьте ссылки на свои проекты: GitHub, приложение или сайт.",
        "Укажите, работали ли в команде и готовы ли к удалённой работе.",
      ],
    },
    en: {
      summary:
        "Software and IT work: building and testing apps and websites, and keeping servers and networks running.",
      roles: [
        "Backend developer",
        "Frontend developer",
        "Mobile developer",
        "QA engineer",
        "DevOps engineer",
        "System administrator",
      ],
      tips: [
        "List the languages and technologies you actually work with.",
        "Link to work you built: GitHub, an app or a website.",
        "Say whether you have worked in a team and whether remote work suits you.",
      ],
    },
  },
  design: {
    uz: {
      summary:
        "Dizayn ishlari: ilova va saytlar interfeysi, brend, reklama va bosma materiallar, qadoq va ichki makon dizayni.",
      roles: [
        "UI/UX dizayner",
        "Grafik dizayner",
        "Moushn-dizayner",
        "Ichki makon dizayneri",
        "SMM dizayner",
      ],
      tips: [
        "Portfolio havolasi eng muhim narsa: Behance, Dribbble yoki PDF.",
        "Qaysi dasturlarda ishlashingizni yozing: Figma, Photoshop, Illustrator.",
        "Har bir ishda aynan sizning hissangiz nima boʻlganini qisqa tushuntiring.",
      ],
    },
    ru: {
      summary:
        "Дизайн: интерфейсы приложений и сайтов, бренд, реклама и полиграфия, упаковка и интерьер.",
      roles: [
        "UI/UX-дизайнер",
        "Графический дизайнер",
        "Моушн-дизайнер",
        "Дизайнер интерьера",
        "SMM-дизайнер",
      ],
      tips: [
        "Главное — ссылка на портфолио: Behance, Dribbble или PDF.",
        "Укажите программы, в которых работаете: Figma, Photoshop, Illustrator.",
        "Коротко поясните, что в каждой работе сделали именно вы.",
      ],
    },
    en: {
      summary:
        "Design work: app and website interfaces, branding, advertising and print, packaging and interiors.",
      roles: [
        "UI/UX designer",
        "Graphic designer",
        "Motion designer",
        "Interior designer",
        "Social media designer",
      ],
      tips: [
        "A portfolio link matters most: Behance, Dribbble or a PDF.",
        "Name the tools you use: Figma, Photoshop, Illustrator.",
        "For each piece, say briefly what part was yours.",
      ],
    },
  },
  product: {
    uz: {
      summary:
        "Mahsulot boshqaruvi: ilova yoki xizmatni nima uchun va qanday rivojlantirishni hal qilish, jamoani bitta maqsadga yoʻnaltirish.",
      roles: [
        "Product manager",
        "Product owner",
        "Loyiha menejeri",
        "Biznes-tahlilchi",
        "Product analyst",
      ],
      tips: [
        "Qaysi mahsulot ustida ishlaganingizni va natijani raqamda yozing.",
        "Foydalanuvchilar bilan qanday ishlaganingizni koʻrsating: suhbat, soʻrovnoma, tahlil.",
        "Dasturchilar va dizaynerlar bilan ishlash tajribangizni qayd eting.",
      ],
    },
    ru: {
      summary:
        "Управление продуктом: решать, зачем и как развивать приложение или сервис, и вести команду к одной цели.",
      roles: [
        "Продакт-менеджер",
        "Product owner",
        "Менеджер проектов",
        "Бизнес-аналитик",
        "Продуктовый аналитик",
      ],
      tips: [
        "Назовите продукт, над которым работали, и результат в цифрах.",
        "Покажите, как работали с пользователями: интервью, опросы, аналитика.",
        "Отметьте опыт работы с разработчиками и дизайнерами.",
      ],
    },
    en: {
      summary:
        "Product management: deciding why and how an app or service should grow, and keeping the team pointed at one goal.",
      roles: [
        "Product manager",
        "Product owner",
        "Project manager",
        "Business analyst",
        "Product analyst",
      ],
      tips: [
        "Name the product you worked on and the result in numbers.",
        "Show how you learned from users: interviews, surveys, analytics.",
        "Mention how you worked with developers and designers.",
      ],
    },
  },
  marketing: {
    uz: {
      summary:
        "Marketing ishlari: mahsulot yoki xizmatni xaridorga yetkazish, ijtimoiy tarmoqlar, reklama va kontent bilan ishlash.",
      roles: [
        "Marketolog",
        "SMM menejer",
        "Target reklama mutaxassisi",
        "Kontent menejer",
        "Kopirayter",
        "SEO mutaxassisi",
      ],
      tips: [
        "Yuritgan sahifa yoki kampaniyalaringizga havola bering.",
        "Natijani raqam bilan yozing: obunachilar, sotuv, arizalar soni.",
        "Qaysi reklama kabinetlari va vositalarda ishlaganingizni koʻrsating.",
      ],
    },
    ru: {
      summary:
        "Маркетинг: продвижение товара или услуги к покупателю, работа с соцсетями, рекламой и контентом.",
      roles: [
        "Маркетолог",
        "SMM-менеджер",
        "Таргетолог",
        "Контент-менеджер",
        "Копирайтер",
        "SEO-специалист",
      ],
      tips: [
        "Дайте ссылки на страницы или кампании, которые вели.",
        "Пишите результат цифрами: подписчики, продажи, количество заявок.",
        "Укажите рекламные кабинеты и инструменты, с которыми работали.",
      ],
    },
    en: {
      summary:
        "Marketing work: bringing a product or service to buyers through social media, advertising and content.",
      roles: [
        "Marketer",
        "Social media manager",
        "Paid ads specialist",
        "Content manager",
        "Copywriter",
        "SEO specialist",
      ],
      tips: [
        "Link to pages or campaigns you ran.",
        "Put results in numbers: followers, sales, leads.",
        "Name the ad platforms and tools you have used.",
      ],
    },
  },
  sales: {
    uz: {
      summary:
        "Sotuv boʻyicha ishlar: mijoz topish, qoʻngʻiroq va uchrashuvlar, shartnoma tuzish va reja bajarish. Daromad koʻpincha foizga bogʻliq.",
      roles: [
        "Sotuv menejeri",
        "Savdo vakili",
        "Call-markaz operatori",
        "Hisob menejeri (key account)",
        "Sotuv boʻlimi rahbari",
      ],
      tips: [
        "Avvalgi ishingizda qancha sotganingizni yoki rejani necha foiz bajarganingizni yozing.",
        "Qaysi mahsulot va mijozlar bilan ishlaganingizni koʻrsating.",
        "Shaxsiy avtomobilingiz boʻlsa, buni ham qoʻshing: savdo vakillariga koʻpincha kerak.",
      ],
    },
    ru: {
      summary:
        "Продажи: поиск клиентов, звонки и встречи, заключение договоров и выполнение плана. Доход часто зависит от процента.",
      roles: [
        "Менеджер по продажам",
        "Торговый представитель",
        "Оператор колл-центра",
        "Менеджер по ключевым клиентам",
        "Руководитель отдела продаж",
      ],
      tips: [
        "Укажите, сколько продавали на прошлой работе или на сколько процентов выполняли план.",
        "Покажите, с какими товарами и клиентами работали.",
        "Если есть личный автомобиль, напишите: торговым представителям он часто нужен.",
      ],
    },
    en: {
      summary:
        "Sales work: finding clients, calls and meetings, closing deals and hitting a plan. Pay often includes commission.",
      roles: [
        "Sales manager",
        "Sales representative",
        "Call centre agent",
        "Key account manager",
        "Head of sales",
      ],
      tips: [
        "Say how much you sold in your last job, or what share of plan you hit.",
        "Show which products and kinds of clients you sold to.",
        "Mention it if you have your own car: field sales roles often need one.",
      ],
    },
  },
  finance: {
    uz: {
      summary:
        "Moliya va buxgalteriya: hisob yuritish, soliq va hisobotlar, toʻlovlar, kassa va moliyaviy rejalashtirish.",
      roles: [
        "Buxgalter",
        "Bosh buxgalter",
        "Kassir",
        "Moliyaviy tahlilchi",
        "Ekonomist",
        "Auditor",
      ],
      tips: [
        "Qaysi dasturlarda ishlaganingizni yozing, masalan 1C yoki Excel.",
        "Qanday hisobotlar topshirganingizni va qaysi soha korxonasida ishlaganingizni koʻrsating.",
        "Sertifikat yoki malaka oshirish kurslaringiz boʻlsa, qoʻshing.",
      ],
    },
    ru: {
      summary:
        "Финансы и бухгалтерия: учёт, налоги и отчётность, платежи, касса и финансовое планирование.",
      roles: [
        "Бухгалтер",
        "Главный бухгалтер",
        "Кассир",
        "Финансовый аналитик",
        "Экономист",
        "Аудитор",
      ],
      tips: [
        "Укажите программы, в которых работали, например 1С или Excel.",
        "Напишите, какую отчётность сдавали и в компании какой отрасли работали.",
        "Добавьте сертификаты и курсы повышения квалификации, если есть.",
      ],
    },
    en: {
      summary:
        "Finance and accounting: bookkeeping, taxes and reporting, payments, cash desk and financial planning.",
      roles: [
        "Accountant",
        "Chief accountant",
        "Cashier",
        "Financial analyst",
        "Economist",
        "Auditor",
      ],
      tips: [
        "Name the software you have used, such as 1C or Excel.",
        "Say which reports you filed and what kind of company you worked for.",
        "Add certificates or courses if you have them.",
      ],
    },
  },
  hr: {
    uz: {
      summary:
        "Kadrlar boʻyicha ishlar: xodim topish va tanlash, ishga qabul qilish hujjatlari, oʻqitish va jamoa bilan ishlash.",
      roles: [
        "HR menejer",
        "Rekruter",
        "Kadrlar boʻlimi inspektori",
        "HR generalist",
        "Oʻqitish boʻyicha mutaxassis",
      ],
      tips: [
        "Qancha va qanday lavozimlarga odam yollaganingizni yozing.",
        "Kadr hujjatlarini yuritish tajribangiz boʻlsa, alohida koʻrsating.",
        "Qaysi ish saytlari va vositalar bilan ishlaganingizni qoʻshing.",
      ],
    },
    ru: {
      summary:
        "Работа с персоналом: поиск и отбор сотрудников, оформление при приёме, обучение и работа с командой.",
      roles: [
        "HR-менеджер",
        "Рекрутер",
        "Инспектор отдела кадров",
        "HR-генералист",
        "Специалист по обучению",
      ],
      tips: [
        "Укажите, скольких людей и на какие должности вы наняли.",
        "Отдельно отметьте опыт кадрового делопроизводства.",
        "Перечислите сайты вакансий и инструменты, с которыми работали.",
      ],
    },
    en: {
      summary:
        "People work: finding and selecting staff, hiring paperwork, training and looking after the team.",
      roles: [
        "HR manager",
        "Recruiter",
        "HR records officer",
        "HR generalist",
        "Training specialist",
      ],
      tips: [
        "Say how many people you hired, and for which roles.",
        "Call out experience with personnel records if you have it.",
        "List the job sites and tools you have worked with.",
      ],
    },
  },
  support: {
    uz: {
      summary:
        "Mijozlarga yordam: telefon, chat va ijtimoiy tarmoqlarda savollarga javob berish, muammolarni hal qilish va buyurtmalarni kuzatish.",
      roles: [
        "Call-markaz operatori",
        "Chat operatori",
        "Qoʻllab-quvvatlash mutaxassisi",
        "Administrator",
        "Mijozlar bilan ishlash menejeri",
      ],
      tips: [
        "Qaysi tillarda erkin gaplashishingizni yozing: oʻzbek, rus, ingliz.",
        "Smenali yoki tungi ishga tayyor boʻlsangiz, buni koʻrsating.",
        "Kompyuterda tez yozish va CRM bilan ishlash tajribangizni qoʻshing.",
      ],
    },
    ru: {
      summary:
        "Поддержка клиентов: ответы на вопросы по телефону, в чате и соцсетях, решение проблем и сопровождение заказов.",
      roles: [
        "Оператор колл-центра",
        "Оператор чата",
        "Специалист поддержки",
        "Администратор",
        "Менеджер по работе с клиентами",
      ],
      tips: [
        "Укажите, на каких языках свободно говорите: узбекский, русский, английский.",
        "Если готовы к сменному или ночному графику, напишите об этом.",
        "Добавьте опыт быстрого набора текста и работы в CRM.",
      ],
    },
    en: {
      summary:
        "Customer support: answering questions by phone, chat and social media, solving problems and following orders through.",
      roles: [
        "Call centre agent",
        "Chat agent",
        "Support specialist",
        "Front desk administrator",
        "Client relations manager",
      ],
      tips: [
        "Say which languages you speak fluently: Uzbek, Russian, English.",
        "Mention it if shift or night work suits you.",
        "Add fast typing and any CRM experience.",
      ],
    },
  },
  "data-ai": {
    uz: {
      summary:
        "Maʼlumotlar va sunʼiy intellekt: maʼlumot yigʻish va tahlil qilish, hisobot va dashboardlar, mashinaviy oʻrganish modellari.",
      roles: [
        "Data analyst",
        "Data scientist",
        "Data engineer",
        "ML muhandis",
        "BI mutaxassisi",
      ],
      tips: [
        "SQL, Python, Excel yoki Power BI kabi vositalarni bilish darajangizni yozing.",
        "Tahlil yoki modelingiz qanday qarorga olib kelganini misol bilan koʻrsating.",
        "Portfolio yoki GitHub havolasini qoʻshing.",
      ],
    },
    ru: {
      summary:
        "Данные и искусственный интеллект: сбор и анализ данных, отчёты и дашборды, модели машинного обучения.",
      roles: [
        "Аналитик данных",
        "Data scientist",
        "Data engineer",
        "ML-инженер",
        "BI-специалист",
      ],
      tips: [
        "Укажите уровень владения SQL, Python, Excel или Power BI.",
        "Покажите на примере, к какому решению привёл ваш анализ или модель.",
        "Добавьте ссылку на портфолио или GitHub.",
      ],
    },
    en: {
      summary:
        "Data and AI: collecting and analysing data, reports and dashboards, machine learning models.",
      roles: [
        "Data analyst",
        "Data scientist",
        "Data engineer",
        "ML engineer",
        "BI specialist",
      ],
      tips: [
        "Say how well you know SQL, Python, Excel or Power BI.",
        "Give an example of a decision your analysis or model led to.",
        "Add a portfolio or GitHub link.",
      ],
    },
  },
  operations: {
    uz: {
      summary:
        "Operatsion ishlar: kompaniyaning kundalik ishini tashkil qilish, taʼminot, hujjatlar va boʻlimlar oʻrtasidagi ishni yoʻlga qoʻyish.",
      roles: [
        "Ofis menejeri",
        "Operatsion menejer",
        "Taʼminot menejeri",
        "Administrator",
        "Ish yurituvchi",
      ],
      tips: [
        "Qanday jarayonlarni yoʻlga qoʻyganingiz yoki yaxshilaganingizni yozing.",
        "Kompyuter dasturlari va hujjat bilan ishlash tajribangizni koʻrsating.",
        "Nechta odam yoki qaysi boʻlimlar bilan ishlaganingizni qoʻshing.",
      ],
    },
    ru: {
      summary:
        "Операционная работа: организация повседневной работы компании, снабжение, документы и взаимодействие отделов.",
      roles: [
        "Офис-менеджер",
        "Операционный менеджер",
        "Менеджер по снабжению",
        "Администратор",
        "Делопроизводитель",
      ],
      tips: [
        "Напишите, какие процессы наладили или улучшили.",
        "Укажите опыт работы с программами и документами.",
        "Добавьте, со сколькими людьми или отделами работали.",
      ],
    },
    en: {
      summary:
        "Operations: running a company's day to day, purchasing, paperwork and how departments work together.",
      roles: [
        "Office manager",
        "Operations manager",
        "Purchasing manager",
        "Administrator",
        "Records clerk",
      ],
      tips: [
        "Say which processes you set up or improved.",
        "Show your experience with office software and paperwork.",
        "Add how many people or which departments you worked with.",
      ],
    },
  },
  horeca: {
    uz: {
      summary:
        "Restoran, kafe va mehmonxonalarda ish: oshxona, zalda xizmat, bar va mehmonlarni kutib olish. Koʻpincha smenali jadval va ovqat beriladi.",
      roles: [
        "Oshpaz",
        "Oshpaz yordamchisi",
        "Ofitsiant",
        "Barmen va barista",
        "Idish yuvuvchi",
        "Mehmonxona administratori",
      ],
      tips: [
        "Qaysi taomlarni tayyorlay olishingizni yoki qaysi oshxonada ishlaganingizni yozing.",
        "Tibbiy daftarchangiz boʻlsa, buni koʻrsating: oshxona ishida koʻpincha soʻraladi.",
        "Smenali, dam olish kunlari yoki kechki ishga tayyorligingizni qoʻshing.",
      ],
    },
    ru: {
      summary:
        "Работа в ресторанах, кафе и гостиницах: кухня, обслуживание зала, бар и встреча гостей. Часто сменный график и питание.",
      roles: [
        "Повар",
        "Помощник повара",
        "Официант",
        "Бармен и бариста",
        "Посудомойщик",
        "Администратор гостиницы",
      ],
      tips: [
        "Напишите, какие блюда умеете готовить или на какой кухне работали.",
        "Укажите, есть ли медицинская книжка: на кухне её часто спрашивают.",
        "Добавьте, готовы ли к сменам, выходным или вечерней работе.",
      ],
    },
    en: {
      summary:
        "Work in restaurants, cafés and hotels: kitchen, floor service, bar and front desk. Often shift work, with meals included.",
      roles: [
        "Cook",
        "Kitchen assistant",
        "Waiter",
        "Bartender and barista",
        "Dishwasher",
        "Hotel receptionist",
      ],
      tips: [
        "Say which dishes you can cook or what kind of kitchen you worked in.",
        "Mention a health certificate if you have one: kitchens often ask for it.",
        "Add whether shifts, weekends or evenings suit you.",
      ],
    },
  },
  retail: {
    uz: {
      summary:
        "Doʻkon va savdo markazlarida ish: xaridorlarga yordam, kassa, tovarni joylash va qabul qilish.",
      roles: [
        "Sotuvchi-konsultant",
        "Kassir",
        "Merchandayzer",
        "Doʻkon mudiri",
        "Tovar qabul qiluvchi",
      ],
      tips: [
        "Qaysi tovarlar bilan ishlaganingizni yozing: oziq-ovqat, kiyim, texnika.",
        "Kassa apparati va pul bilan ishlash tajribangizni koʻrsating.",
        "Uyingizga yaqin doʻkonni tanlang: xaritada masofa koʻrsatilgan.",
      ],
    },
    ru: {
      summary:
        "Работа в магазинах и торговых центрах: помощь покупателям, касса, выкладка и приёмка товара.",
      roles: [
        "Продавец-консультант",
        "Кассир",
        "Мерчендайзер",
        "Заведующий магазином",
        "Приёмщик товара",
      ],
      tips: [
        "Напишите, с какими товарами работали: продукты, одежда, техника.",
        "Укажите опыт работы с кассовым аппаратом и наличными.",
        "Выбирайте магазин ближе к дому: расстояние видно на карте.",
      ],
    },
    en: {
      summary:
        "Work in shops and malls: helping customers, the till, stocking shelves and receiving goods.",
      roles: [
        "Sales assistant",
        "Cashier",
        "Merchandiser",
        "Store manager",
        "Goods receiver",
      ],
      tips: [
        "Say which goods you have sold: groceries, clothing, electronics.",
        "Mention experience with a cash register and handling cash.",
        "Pick a shop near home: the map shows the distance.",
      ],
    },
  },
  "logistics-delivery": {
    uz: {
      summary:
        "Logistika va yetkazib berish: buyurtmalarni manzilga yetkazish, yuk tashishni rejalashtirish va kuzatish.",
      roles: [
        "Kuryer",
        "Piyoda yoki velokuryer",
        "Logist",
        "Dispetcher",
        "Ekspeditor",
      ],
      tips: [
        "Oʻz transportingiz boʻlsa, turini yozing: avtomobil, skuter, velosiped.",
        "Shaharni yaxshi bilishingizni va qaysi tumanlarda ishlay olishingizni koʻrsating.",
        "Smartfon va xarita ilovalari bilan ishlay olishingizni qoʻshing.",
      ],
    },
    ru: {
      summary:
        "Логистика и доставка: доставка заказов по адресам, планирование и отслеживание перевозок.",
      roles: [
        "Курьер",
        "Пеший или велокурьер",
        "Логист",
        "Диспетчер",
        "Экспедитор",
      ],
      tips: [
        "Если есть свой транспорт, укажите какой: автомобиль, скутер, велосипед.",
        "Напишите, хорошо ли знаете город и в каких районах готовы работать.",
        "Добавьте, что уверенно пользуетесь смартфоном и картами.",
      ],
    },
    en: {
      summary:
        "Logistics and delivery: getting orders to the door, planning and tracking shipments.",
      roles: [
        "Courier",
        "Foot or bike courier",
        "Logistics coordinator",
        "Dispatcher",
        "Freight forwarder",
      ],
      tips: [
        "If you have your own transport, say what: car, scooter, bicycle.",
        "Say how well you know the city and which districts you can cover.",
        "Mention that you are comfortable with a smartphone and map apps.",
      ],
    },
  },
  construction: {
    uz: {
      summary:
        "Qurilish ishlari: bino va uylar qurish, taʼmirlash va pardozlash, elektr va santexnika montaji. Koʻp ish obyektda boʻladi.",
      roles: [
        "Gʻisht teruvchi",
        "Payvandchi",
        "Elektrik",
        "Santexnik",
        "Pardozlovchi (suvoqchi, kafelchi)",
        "Qurilish ustasi (prorab)",
      ],
      tips: [
        "Qaysi ishlarni qila olishingizni va necha yil tajribangiz borligini yozing.",
        "Bajargan ishlaringiz rasmini koʻrsatsangiz, ishonch oshadi.",
        "Oʻz asbob-uskunangiz boʻlsa yoki boshqa shaharga borishga tayyor boʻlsangiz, qoʻshing.",
      ],
    },
    ru: {
      summary:
        "Строительство: возведение зданий и домов, ремонт и отделка, монтаж электрики и сантехники. Работа в основном на объекте.",
      roles: [
        "Каменщик",
        "Сварщик",
        "Электрик",
        "Сантехник",
        "Отделочник (штукатур, плиточник)",
        "Прораб",
      ],
      tips: [
        "Напишите, какие работы выполняете и сколько лет опыта.",
        "Фото выполненных работ заметно повышают доверие.",
        "Укажите, если есть свой инструмент или готовы работать в другом городе.",
      ],
    },
    en: {
      summary:
        "Construction: building houses and other buildings, repair and finishing, electrical and plumbing installation. Most work is on site.",
      roles: [
        "Bricklayer",
        "Welder",
        "Electrician",
        "Plumber",
        "Finisher (plasterer, tiler)",
        "Site foreman",
      ],
      tips: [
        "Say what work you do and how many years of experience you have.",
        "Photos of finished work build trust quickly.",
        "Mention your own tools, or that you can work in another city.",
      ],
    },
  },
  driver: {
    uz: {
      summary:
        "Haydovchilik ishlari: yuk va yoʻlovchi tashish, korxona yoki shaxsiy haydovchi. Talab qilinadigan guvohnoma toifasi har eʼlonda koʻrsatilgan.",
      roles: [
        "Yuk mashinasi haydovchisi",
        "Taksi haydovchisi",
        "Shaxsiy haydovchi",
        "Avtobus haydovchisi",
        "Yetkazib berish haydovchisi",
        "Maxsus texnika haydovchisi",
      ],
      tips: [
        "Haydovchilik guvohnomangiz toifasini va staj yilini yozing.",
        "Qaysi mashinalarda ishlaganingizni va yoʻlda avariyasiz yurganingizni koʻrsating.",
        "Uzoq qatnovga yoki tungi ishga tayyor boʻlsangiz, qoʻshing.",
      ],
    },
    ru: {
      summary:
        "Работа водителем: грузо- и пассажироперевозки, водитель компании или личный водитель. Нужная категория прав указана в каждой вакансии.",
      roles: [
        "Водитель грузовика",
        "Водитель такси",
        "Личный водитель",
        "Водитель автобуса",
        "Водитель на доставку",
        "Водитель спецтехники",
      ],
      tips: [
        "Укажите категорию прав и стаж вождения.",
        "Напишите, на каких машинах работали и что ездите без аварий.",
        "Добавьте, готовы ли к дальним рейсам или ночной работе.",
      ],
    },
    en: {
      summary:
        "Driving work: freight and passengers, company or personal driver. Each vacancy states the licence category it needs.",
      roles: [
        "Truck driver",
        "Taxi driver",
        "Personal driver",
        "Bus driver",
        "Delivery driver",
        "Heavy equipment operator",
      ],
      tips: [
        "Give your licence category and years of driving.",
        "Say which vehicles you have driven and that your record is clean.",
        "Mention it if long hauls or night work suit you.",
      ],
    },
  },
  warehouse: {
    uz: {
      summary:
        "Ombor ishlari: tovarni qabul qilish, joylash, buyurtma yigʻish va joʻnatish, qoldiqni hisoblash.",
      roles: [
        "Omborchi",
        "Yuk ortuvchi",
        "Buyurtma yigʻuvchi (komplektovshik)",
        "Avtoyuklagich haydovchisi",
        "Ombor mudiri",
      ],
      tips: [
        "Ogʻir yuk bilan ishlay olishingizni va jismoniy holatingizni yozing.",
        "Avtoyuklagich (pogruzchik) guvohnomangiz boʻlsa, albatta koʻrsating.",
        "Skaner yoki ombor dasturida ishlagan boʻlsangiz, qoʻshing.",
      ],
    },
    ru: {
      summary:
        "Работа на складе: приёмка и размещение товара, сборка и отгрузка заказов, учёт остатков.",
      roles: [
        "Кладовщик",
        "Грузчик",
        "Комплектовщик",
        "Водитель погрузчика",
        "Заведующий складом",
      ],
      tips: [
        "Напишите, готовы ли к физической работе с тяжёлыми грузами.",
        "Если есть удостоверение водителя погрузчика, обязательно укажите.",
        "Добавьте опыт работы со сканером или складской программой.",
      ],
    },
    en: {
      summary:
        "Warehouse work: receiving and storing goods, picking and shipping orders, counting stock.",
      roles: [
        "Storekeeper",
        "Loader",
        "Order picker",
        "Forklift driver",
        "Warehouse manager",
      ],
      tips: [
        "Say whether heavy physical work suits you.",
        "Be sure to mention a forklift licence if you have one.",
        "Add any experience with scanners or warehouse software.",
      ],
    },
  },
  security: {
    uz: {
      summary:
        "Qoʻriqlash ishlari: obyekt, doʻkon va binolarni qoʻriqlash, kirish-chiqishni nazorat qilish va kuzatuv kameralari.",
      roles: [
        "Qoʻriqchi",
        "Kuzatuv operatori",
        "Nazoratchi",
        "Qoʻriqlash boʻlimi boshligʻi",
      ],
      tips: [
        "Qoʻriqlash yoki harbiy xizmat tajribangizni yozing.",
        "Sutkalik smena (masalan, bir sutka ishlab, ikki sutka dam) sizga mosligini koʻrsating.",
        "Uyingizdan obyektgacha boʻlgan masofaga qarang: smena uzoq boʻladi.",
      ],
    },
    ru: {
      summary:
        "Охрана: охрана объектов, магазинов и зданий, контроль входа и выхода, видеонаблюдение.",
      roles: [
        "Охранник",
        "Оператор видеонаблюдения",
        "Контролёр",
        "Начальник службы охраны",
      ],
      tips: [
        "Напишите об опыте в охране или службе в армии.",
        "Укажите, подходит ли вам суточный график, например сутки через двое.",
        "Смотрите на расстояние от дома до объекта: смены длинные.",
      ],
    },
    en: {
      summary:
        "Security work: guarding sites, shops and buildings, controlling entry and watching CCTV.",
      roles: [
        "Security guard",
        "CCTV operator",
        "Access controller",
        "Head of security",
      ],
      tips: [
        "Mention security or military service experience.",
        "Say whether 24-hour shifts, such as one day on and two off, suit you.",
        "Check the distance from home to the site: shifts are long.",
      ],
    },
  },
  cleaning: {
    uz: {
      summary:
        "Tozalash ishlari: ofis, xonadon, savdo markazi va hududlarni tozalash. Koʻpincha qisqa yoki moslashuvchan jadval boʻladi.",
      roles: [
        "Farrosh",
        "Ofis tozalovchi",
        "Uy bekasi yordamchisi",
        "Hudud tozalovchi",
        "Kliningchi",
      ],
      tips: [
        "Qaysi vaqtda ishlay olishingizni yozing: ertalab, kechqurun yoki dam olish kunlari.",
        "Tozalash vositalari va uskunalari bilan ishlash tajribangizni koʻrsating.",
        "Uyingizga yaqin ishni tanlang: xaritada masofa koʻrsatilgan.",
      ],
    },
    ru: {
      summary:
        "Уборка: офисы, квартиры, торговые центры и территории. Часто короткий или гибкий график.",
      roles: [
        "Уборщица",
        "Уборщик офисов",
        "Помощница по дому",
        "Дворник",
        "Специалист клининга",
      ],
      tips: [
        "Укажите, в какое время можете работать: утром, вечером или в выходные.",
        "Напишите об опыте с моющими средствами и техникой.",
        "Выбирайте работу ближе к дому: расстояние видно на карте.",
      ],
    },
    en: {
      summary:
        "Cleaning work: offices, homes, malls and outdoor areas. Hours are often short or flexible.",
      roles: [
        "Cleaner",
        "Office cleaner",
        "Housekeeper",
        "Groundskeeper",
        "Professional cleaning crew",
      ],
      tips: [
        "Say when you can work: mornings, evenings or weekends.",
        "Mention experience with cleaning products and equipment.",
        "Pick work near home: the map shows the distance.",
      ],
    },
  },
  beauty: {
    uz: {
      summary:
        "Goʻzallik saloni ishlari: soch turmagi, manikyur, kosmetologiya va massaj. Daromad koʻpincha mijozlar soniga bogʻliq.",
      roles: [
        "Sartarosh",
        "Stilist",
        "Manikyur ustasi",
        "Kosmetolog",
        "Massajchi",
        "Salon administratori",
      ],
      tips: [
        "Ishlaringiz rasmi yoki Instagram sahifangizga havola qoʻshing.",
        "Kurs yoki sertifikatlaringizni va qancha tajribangiz borligini yozing.",
        "Oʻz mijozlaringiz bazasi boʻlsa, buni ham koʻrsating.",
      ],
    },
    ru: {
      summary:
        "Работа в салонах красоты: стрижки и укладки, маникюр, косметология и массаж. Доход часто зависит от числа клиентов.",
      roles: [
        "Парикмахер",
        "Стилист",
        "Мастер маникюра",
        "Косметолог",
        "Массажист",
        "Администратор салона",
      ],
      tips: [
        "Добавьте фото работ или ссылку на Instagram.",
        "Укажите курсы, сертификаты и опыт работы.",
        "Если есть своя клиентская база, напишите об этом.",
      ],
    },
    en: {
      summary:
        "Salon work: hair, nails, cosmetology and massage. Earnings often depend on how many clients you see.",
      roles: [
        "Hairdresser",
        "Stylist",
        "Nail technician",
        "Cosmetologist",
        "Massage therapist",
        "Salon receptionist",
      ],
      tips: [
        "Add photos of your work or an Instagram link.",
        "List courses, certificates and years of experience.",
        "Mention it if you bring your own clients.",
      ],
    },
  },
  manufacturing: {
    uz: {
      summary:
        "Ishlab chiqarish: zavod va sexlarda stanok va liniyalarda ishlash, mahsulot yigʻish, qadoqlash va sifat nazorati.",
      roles: [
        "Stanok operatori",
        "Tikuvchi",
        "Qadoqlovchi",
        "Chilangar",
        "Sifat nazoratchisi",
        "Smena ustasi",
      ],
      tips: [
        "Qaysi stanok yoki uskunada ishlaganingizni yozing.",
        "Razryad yoki malaka hujjatingiz boʻlsa, koʻrsating.",
        "Smenali va tungi ishga tayyorligingizni qoʻshing: zavodlarda koʻp uchraydi.",
      ],
    },
    ru: {
      summary:
        "Производство: работа на станках и линиях заводов и цехов, сборка, упаковка и контроль качества.",
      roles: [
        "Оператор станка",
        "Швея",
        "Упаковщик",
        "Слесарь",
        "Контролёр качества",
        "Мастер смены",
      ],
      tips: [
        "Напишите, на каких станках или оборудовании работали.",
        "Укажите разряд или документ о квалификации, если есть.",
        "Добавьте, готовы ли к сменам и ночной работе: на заводах это частое условие.",
      ],
    },
    en: {
      summary:
        "Manufacturing: running machines and lines in plants and workshops, assembly, packing and quality control.",
      roles: [
        "Machine operator",
        "Sewing machinist",
        "Packer",
        "Fitter",
        "Quality inspector",
        "Shift supervisor",
      ],
      tips: [
        "Say which machines or equipment you have worked on.",
        "Mention a trade grade or qualification if you have one.",
        "Add whether shifts and nights suit you: plants often run them.",
      ],
    },
  },
  agriculture: {
    uz: {
      summary:
        "Qishloq xoʻjaligi: dala, bogʻ va issiqxonada ishlash, chorvachilik, hosil yigʻish va qishloq texnikasi. Koʻp ishlar mavsumiy.",
      roles: [
        "Dehqon va ishchi",
        "Bogʻbon",
        "Issiqxona ishchisi",
        "Chorvador",
        "Traktorchi",
        "Agronom",
      ],
      tips: [
        "Qaysi ekin yoki hayvonlar bilan ishlaganingizni yozing.",
        "Traktor yoki boshqa texnikani boshqara olsangiz, koʻrsating.",
        "Mavsumiy ishga yoki boshqa hududda yashab ishlashga tayyorligingizni qoʻshing.",
      ],
    },
    ru: {
      summary:
        "Сельское хозяйство: работа в поле, саду и теплице, животноводство, сбор урожая и сельхозтехника. Многие работы сезонные.",
      roles: [
        "Разнорабочий в хозяйстве",
        "Садовник",
        "Работник теплицы",
        "Животновод",
        "Тракторист",
        "Агроном",
      ],
      tips: [
        "Напишите, с какими культурами или животными работали.",
        "Укажите, если умеете управлять трактором или другой техникой.",
        "Добавьте, готовы ли к сезонной работе или работе с проживанием в другом регионе.",
      ],
    },
    en: {
      summary:
        "Agriculture: field, orchard and greenhouse work, livestock, harvesting and farm machinery. Much of it is seasonal.",
      roles: [
        "Farm worker",
        "Gardener",
        "Greenhouse worker",
        "Livestock keeper",
        "Tractor driver",
        "Agronomist",
      ],
      tips: [
        "Say which crops or animals you have worked with.",
        "Mention it if you can drive a tractor or other machinery.",
        "Add whether seasonal work, or living on site in another region, suits you.",
      ],
    },
  },
  "foreign-jobs": {
    uz: {
      summary:
        "Chet eldagi ishlar: boshqa davlatlarda qurilish, ishlab chiqarish, qishloq xoʻjaligi va xizmat koʻrsatish sohalarida ish. Taklifni har doim diqqat bilan tekshiring.",
      roles: [
        "Qurilish ishchisi",
        "Zavod ishchisi",
        "Mavsumiy qishloq xoʻjaligi ishchisi",
        "Haydovchi",
        "Parvarish xodimi",
        "Mehmonxona xodimi",
      ],
      tips: [
        "Ish uchun oldindan pul soʻragan vositachiga toʻlamang.",
        "Shartnoma, ish haqi, turar joy va viza shartlarini yozma ravishda oling.",
        "Qaysi tilni bilishingizni va pasportingiz amal qilish muddatini yozing.",
      ],
    },
    ru: {
      summary:
        "Работа за рубежом: стройка, производство, сельское хозяйство и сфера услуг в других странах. Всегда внимательно проверяйте предложение.",
      roles: [
        "Строитель",
        "Рабочий на заводе",
        "Сезонный сельхозрабочий",
        "Водитель",
        "Сиделка",
        "Работник гостиницы",
      ],
      tips: [
        "Не платите посреднику, который просит деньги за работу заранее.",
        "Получите условия договора, зарплаты, жилья и визы в письменном виде.",
        "Укажите, какие языки знаете и до какого срока действует паспорт.",
      ],
    },
    en: {
      summary:
        "Jobs abroad: construction, factories, farming and services in other countries. Always check an offer carefully.",
      roles: [
        "Construction worker",
        "Factory worker",
        "Seasonal farm worker",
        "Driver",
        "Caregiver",
        "Hotel staff",
      ],
      tips: [
        "Never pay an agent who asks for money up front for a job.",
        "Get the contract, pay, housing and visa terms in writing.",
        "Say which languages you speak and when your passport expires.",
      ],
    },
  },
};

/** Exposed for the coverage test. */
export const TRADE_GUIDES: Readonly<Record<string, Record<Loc, TradeGuide>>> =
  GUIDES;

/** The guide for a trade by slug, in `locale` (Uzbek for an unknown one). */
export function tradeGuide(
  locale: string,
  slug: string | null | undefined,
): TradeGuide | null {
  const guide = slug ? GUIDES[slug] : undefined;
  if (!guide) return null;
  return guide[locale as Loc] ?? guide.uz;
}
