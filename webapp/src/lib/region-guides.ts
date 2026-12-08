/**
 * A short profile of each viloyat, shown on its landing page (/hudud/[region]).
 *
 * The fourteen region pages carried one templated intro and meta description
 * with only the place name swapped in. These say, per region and language,
 * where its centre is, what its economy is known for (which is where most of
 * the work is) and its main towns, so each page has text of its own. Uzbek is
 * written first.
 *
 * Only durable, well-known facts: no figures, no wages, no dates, nothing
 * that a year of news could make wrong. Keyed exactly as `UZ_REGION_NAMES`.
 */
export type RegionGuide = {
  /** One or two sentences; also the page's meta description. */
  summary: string;
  /** What the region's economy is known for. */
  industries: string[];
  /** The centre and other main towns (districts, for the capital). */
  places: string[];
};

type Loc = "uz" | "ru" | "en";

const GUIDES: Record<string, Record<Loc, RegionGuide>> = {
  "Toshkent shahri": {
    uz: {
      summary:
        "Toshkent shahri — poytaxt va mamlakatdagi eng katta mehnat bozori: savdo, xizmat koʻrsatish, qurilish, logistika va IT boʻyicha ish eng koʻp shu yerda.",
      industries: [
        "Savdo va xizmat koʻrsatish",
        "Qurilish",
        "Logistika va yetkazib berish",
        "Restoran va mehmonxona",
        "IT va ofis ishlari",
      ],
      places: ["Chilonzor", "Yunusobod", "Mirzo Ulugʻbek", "Sergeli", "Yashnobod"],
    },
    ru: {
      summary:
        "Ташкент — столица и крупнейший рынок труда страны: больше всего работы в торговле, сфере услуг, строительстве, логистике и IT.",
      industries: [
        "Торговля и услуги",
        "Строительство",
        "Логистика и доставка",
        "Рестораны и гостиницы",
        "IT и офисная работа",
      ],
      places: ["Чиланзар", "Юнусабад", "Мирзо-Улугбек", "Сергели", "Яшнабад"],
    },
    en: {
      summary:
        "Tashkent is the capital and the country's largest job market: most of the work is in trade, services, construction, logistics and IT.",
      industries: [
        "Trade and services",
        "Construction",
        "Logistics and delivery",
        "Restaurants and hotels",
        "IT and office work",
      ],
      places: ["Chilanzar", "Yunusabad", "Mirzo Ulugbek", "Sergeli", "Yashnabad"],
    },
  },
  "Toshkent viloyati": {
    uz: {
      summary:
        "Toshkent viloyati sanoat hududi: Olmaliq, Angren, Chirchiq va Bekobodda kon, metallurgiya, kimyo va energetika, poytaxt atrofida qishloq xoʻjaligi.",
      industries: [
        "Kon va metallurgiya",
        "Kimyo sanoati",
        "Energetika",
        "Qurilish materiallari",
        "Qishloq xoʻjaligi",
      ],
      places: ["Nurafshon", "Olmaliq", "Angren", "Chirchiq", "Bekobod"],
    },
    ru: {
      summary:
        "Ташкентская область промышленная: в Алмалыке, Ангрене, Чирчике и Бекабаде — горнодобыча, металлургия, химия и энергетика, у столицы — сельское хозяйство.",
      industries: [
        "Горнодобыча и металлургия",
        "Химическая промышленность",
        "Энергетика",
        "Стройматериалы",
        "Сельское хозяйство",
      ],
      places: ["Нурафшан", "Алмалык", "Ангрен", "Чирчик", "Бекабад"],
    },
    en: {
      summary:
        "Tashkent Region is industrial: mining, metallurgy, chemicals and energy in Almalyk, Angren, Chirchik and Bekabad, and farming around the capital.",
      industries: [
        "Mining and metallurgy",
        "Chemicals",
        "Energy",
        "Building materials",
        "Agriculture",
      ],
      places: ["Nurafshan", "Almalyk", "Angren", "Chirchik", "Bekabad"],
    },
  },
  Andijon: {
    uz: {
      summary:
        "Andijon — Fargʻona vodiysining sharqiy viloyati: Asakadagi avtomobil zavodi, toʻqimachilik, qishloq xoʻjaligi va savdo asosiy ish beruvchilar.",
      industries: [
        "Avtomobil sanoati",
        "Toʻqimachilik va tikuvchilik",
        "Qishloq xoʻjaligi",
        "Savdo",
      ],
      places: ["Andijon", "Asaka", "Xonobod", "Shahrixon"],
    },
    ru: {
      summary:
        "Андижан — восток Ферганской долины: главные работодатели — автозавод в Асаке, текстиль, сельское хозяйство и торговля.",
      industries: [
        "Автомобильная промышленность",
        "Текстиль и швейное дело",
        "Сельское хозяйство",
        "Торговля",
      ],
      places: ["Андижан", "Асака", "Ханабад", "Шахрихан"],
    },
    en: {
      summary:
        "Andijan is the eastern end of the Fergana Valley: the car plant in Asaka, textiles, farming and trade are the main employers.",
      industries: [
        "Car manufacturing",
        "Textiles and garments",
        "Agriculture",
        "Trade",
      ],
      places: ["Andijan", "Asaka", "Khanabad", "Shahrikhan"],
    },
  },
  "Farg'ona": {
    uz: {
      summary:
        "Fargʻona — vodiyning sanoat markazi: neftni qayta ishlash, kimyo, toʻqimachilik, Margʻilon ipagi va Rishton kulolchiligi bilan tanilgan.",
      industries: [
        "Neft va kimyo",
        "Toʻqimachilik va ipakchilik",
        "Hunarmandchilik",
        "Qishloq xoʻjaligi",
        "Savdo",
      ],
      places: ["Fargʻona", "Margʻilon", "Qoʻqon", "Quvasoy", "Rishton"],
    },
    ru: {
      summary:
        "Фергана — промышленный центр долины: нефтепереработка, химия, текстиль, маргиланский шёлк и риштанская керамика.",
      industries: [
        "Нефтепереработка и химия",
        "Текстиль и шёлк",
        "Ремёсла",
        "Сельское хозяйство",
        "Торговля",
      ],
      places: ["Фергана", "Маргилан", "Коканд", "Кувасай", "Риштан"],
    },
    en: {
      summary:
        "Fergana is the valley's industrial centre, known for oil refining, chemicals, textiles, Margilan silk and Rishtan ceramics.",
      industries: [
        "Oil refining and chemicals",
        "Textiles and silk",
        "Crafts",
        "Agriculture",
        "Trade",
      ],
      places: ["Fergana", "Margilan", "Kokand", "Kuvasay", "Rishtan"],
    },
  },
  Namangan: {
    uz: {
      summary:
        "Namangan — Fargʻona vodiysining shimoliy viloyati: toʻqimachilik va tikuvchilik, oziq-ovqat sanoati, bogʻdorchilik va savdo asosiy tarmoqlar.",
      industries: [
        "Toʻqimachilik va tikuvchilik",
        "Oziq-ovqat sanoati",
        "Bogʻdorchilik",
        "Savdo",
      ],
      places: ["Namangan", "Chust", "Chortoq", "Pop", "Kosonsoy"],
    },
    ru: {
      summary:
        "Наманган — север Ферганской долины: основные отрасли — текстиль и швейное дело, пищевая промышленность, садоводство и торговля.",
      industries: [
        "Текстиль и швейное дело",
        "Пищевая промышленность",
        "Садоводство",
        "Торговля",
      ],
      places: ["Наманган", "Чуст", "Чартак", "Пап", "Касансай"],
    },
    en: {
      summary:
        "Namangan is the north of the Fergana Valley: textiles and garments, food processing, orchards and trade are the main industries.",
      industries: [
        "Textiles and garments",
        "Food processing",
        "Orchards",
        "Trade",
      ],
      places: ["Namangan", "Chust", "Chartak", "Pap", "Kasansay"],
    },
  },
  Samarqand: {
    uz: {
      summary:
        "Samarqand — tarixiy shahar va turizm markazi: mehmonxona, restoran va xizmat koʻrsatish, oziq-ovqat sanoati, qishloq xoʻjaligi va savdoda ish koʻp.",
      industries: [
        "Turizm va mehmonxona",
        "Restoran va xizmat koʻrsatish",
        "Oziq-ovqat sanoati",
        "Qishloq xoʻjaligi",
        "Savdo",
      ],
      places: ["Samarqand", "Kattaqoʻrgʻon", "Urgut", "Bulungʻur"],
    },
    ru: {
      summary:
        "Самарканд — исторический город и центр туризма: много работы в гостиницах, ресторанах и услугах, пищевой промышленности, сельском хозяйстве и торговле.",
      industries: [
        "Туризм и гостиницы",
        "Рестораны и услуги",
        "Пищевая промышленность",
        "Сельское хозяйство",
        "Торговля",
      ],
      places: ["Самарканд", "Каттакурган", "Ургут", "Булунгур"],
    },
    en: {
      summary:
        "Samarkand is a historic city and tourism hub: plenty of work in hotels, restaurants and services, food processing, farming and trade.",
      industries: [
        "Tourism and hotels",
        "Restaurants and services",
        "Food processing",
        "Agriculture",
        "Trade",
      ],
      places: ["Samarkand", "Kattakurgan", "Urgut", "Bulungur"],
    },
  },
  Buxoro: {
    uz: {
      summary:
        "Buxoro — qadimiy shahar va turizm markazi: mehmonxona va xizmat koʻrsatish, neft-gazni qayta ishlash, toʻqimachilik va qishloq xoʻjaligi asosiy tarmoqlar.",
      industries: [
        "Turizm va mehmonxona",
        "Neft va gaz",
        "Toʻqimachilik",
        "Qishloq xoʻjaligi",
        "Hunarmandchilik",
      ],
      places: ["Buxoro", "Kogon", "Gʻijduvon", "Qorakoʻl"],
    },
    ru: {
      summary:
        "Бухара — древний город и центр туризма: основные отрасли — гостиницы и услуги, переработка нефти и газа, текстиль и сельское хозяйство.",
      industries: [
        "Туризм и гостиницы",
        "Нефть и газ",
        "Текстиль",
        "Сельское хозяйство",
        "Ремёсла",
      ],
      places: ["Бухара", "Каган", "Гиждуван", "Каракуль"],
    },
    en: {
      summary:
        "Bukhara is an ancient city and tourism hub: hotels and services, oil and gas processing, textiles and farming are the main industries.",
      industries: [
        "Tourism and hotels",
        "Oil and gas",
        "Textiles",
        "Agriculture",
        "Crafts",
      ],
      places: ["Bukhara", "Kagan", "Gijduvan", "Karakul"],
    },
  },
  Navoiy: {
    uz: {
      summary:
        "Navoiy — kon sanoati viloyati: Zarafshon va Uchquduqda oltin va boshqa konlar, Navoiy shahrida kimyo va energetika. Ish koʻpincha smenali.",
      industries: [
        "Kon sanoati",
        "Kimyo sanoati",
        "Energetika",
        "Qurilish",
        "Chorvachilik",
      ],
      places: ["Navoiy", "Zarafshon", "Uchquduq", "Nurota"],
    },
    ru: {
      summary:
        "Навои — горнодобывающая область: золото и другие месторождения в Зарафшане и Учкудуке, химия и энергетика в самом Навои. Работа часто вахтовая.",
      industries: [
        "Горнодобыча",
        "Химическая промышленность",
        "Энергетика",
        "Строительство",
        "Животноводство",
      ],
      places: ["Навои", "Зарафшан", "Учкудук", "Нурата"],
    },
    en: {
      summary:
        "Navoi is a mining region: gold and other mines around Zarafshan and Uchkuduk, chemicals and energy in Navoi city. Work is often on rotation.",
      industries: [
        "Mining",
        "Chemicals",
        "Energy",
        "Construction",
        "Livestock",
      ],
      places: ["Navoi", "Zarafshan", "Uchkuduk", "Nurata"],
    },
  },
  Qashqadaryo: {
    uz: {
      summary:
        "Qashqadaryo — neft-gaz viloyati: Muborak va Shoʻrtandagi gaz korxonalari, gʻallachilik, paxtachilik va chorvachilik. Markazi — Qarshi.",
      industries: [
        "Neft va gaz",
        "Gaz kimyosi",
        "Qishloq xoʻjaligi",
        "Chorvachilik",
        "Qurilish",
      ],
      places: ["Qarshi", "Shahrisabz", "Kitob", "Muborak", "Gʻuzor"],
    },
    ru: {
      summary:
        "Кашкадарьинская область — нефтегазовая: газовые предприятия в Мубареке и Шуртане, зерно, хлопок и животноводство. Центр — Карши.",
      industries: [
        "Нефть и газ",
        "Газохимия",
        "Сельское хозяйство",
        "Животноводство",
        "Строительство",
      ],
      places: ["Карши", "Шахрисабз", "Китаб", "Мубарек", "Гузар"],
    },
    en: {
      summary:
        "Kashkadarya Region is oil and gas country: gas plants at Mubarek and Shurtan, grain, cotton and livestock. Its centre is Karshi.",
      industries: [
        "Oil and gas",
        "Gas chemicals",
        "Agriculture",
        "Livestock",
        "Construction",
      ],
      places: ["Karshi", "Shahrisabz", "Kitab", "Mubarek", "Guzar"],
    },
  },
  Surxondaryo: {
    uz: {
      summary:
        "Surxondaryo — mamlakat janubi: issiq iqlimda erta sabzavot, meva va paxta yetishtiriladi, Termiz esa Afgʻoniston bilan savdo va tranzit markazi.",
      industries: [
        "Qishloq xoʻjaligi",
        "Tranzit va logistika",
        "Savdo",
        "Qurilish",
      ],
      places: ["Termiz", "Denov", "Sherobod", "Shoʻrchi"],
    },
    ru: {
      summary:
        "Сурхандарьинская область — юг страны: ранние овощи, фрукты и хлопок, а Термез — центр торговли и транзита с Афганистаном.",
      industries: [
        "Сельское хозяйство",
        "Транзит и логистика",
        "Торговля",
        "Строительство",
      ],
      places: ["Термез", "Денау", "Шерабад", "Шурчи"],
    },
    en: {
      summary:
        "Surkhandarya Region is the far south: early vegetables, fruit and cotton, and Termez is a hub for trade and transit with Afghanistan.",
      industries: [
        "Agriculture",
        "Transit and logistics",
        "Trade",
        "Construction",
      ],
      places: ["Termez", "Denau", "Sherabad", "Shurchi"],
    },
  },
  Jizzax: {
    uz: {
      summary:
        "Jizzax — Toshkent va Samarqand oraligʻidagi viloyat: gʻalla va paxta, qurilish materiallari va oziq-ovqat sanoati, Zomin togʻlarida dam olish maskanlari.",
      industries: [
        "Qishloq xoʻjaligi",
        "Qurilish materiallari",
        "Oziq-ovqat sanoati",
        "Turizm va dam olish",
      ],
      places: ["Jizzax", "Gagarin", "Doʻstlik", "Zomin"],
    },
    ru: {
      summary:
        "Джизак — область между Ташкентом и Самаркандом: зерно и хлопок, стройматериалы и пищевая промышленность, зоны отдыха в горах Заамина.",
      industries: [
        "Сельское хозяйство",
        "Стройматериалы",
        "Пищевая промышленность",
        "Туризм и отдых",
      ],
      places: ["Джизак", "Гагарин", "Дустлик", "Заамин"],
    },
    en: {
      summary:
        "Jizzakh lies between Tashkent and Samarkand: grain and cotton, building materials and food processing, and mountain resorts around Zaamin.",
      industries: [
        "Agriculture",
        "Building materials",
        "Food processing",
        "Tourism and leisure",
      ],
      places: ["Jizzakh", "Gagarin", "Dustlik", "Zaamin"],
    },
  },
  Sirdaryo: {
    uz: {
      summary:
        "Sirdaryo — kichik viloyat: qishloq xoʻjaligi, Shirindagi issiqlik elektr stansiyasi va oziq-ovqat sanoati asosiy ish beruvchilar. Markazi — Guliston.",
      industries: [
        "Qishloq xoʻjaligi",
        "Energetika",
        "Oziq-ovqat sanoati",
        "Qurilish",
      ],
      places: ["Guliston", "Yangiyer", "Shirin", "Sirdaryo"],
    },
    ru: {
      summary:
        "Сырдарьинская область небольшая: главные работодатели — сельское хозяйство, электростанция в Ширине и пищевая промышленность. Центр — Гулистан.",
      industries: [
        "Сельское хозяйство",
        "Энергетика",
        "Пищевая промышленность",
        "Строительство",
      ],
      places: ["Гулистан", "Янгиер", "Ширин", "Сырдарья"],
    },
    en: {
      summary:
        "Syrdarya Region is small: farming, the power plant at Shirin and food processing are the main employers. Its centre is Gulistan.",
      industries: [
        "Agriculture",
        "Energy",
        "Food processing",
        "Construction",
      ],
      places: ["Gulistan", "Yangiyer", "Shirin", "Syrdarya"],
    },
  },
  Xorazm: {
    uz: {
      summary:
        "Xorazm — Amudaryo boʻyidagi viloyat: Xiva turizmi, paxta, sholi va qovun yetishtirish, toʻqimachilik asosiy tarmoqlar. Markazi — Urganch.",
      industries: [
        "Turizm va mehmonxona",
        "Qishloq xoʻjaligi",
        "Toʻqimachilik",
        "Savdo",
      ],
      places: ["Urganch", "Xiva", "Xonqa", "Hazorasp"],
    },
    ru: {
      summary:
        "Хорезм — область у Амударьи: основные отрасли — туризм в Хиве, хлопок, рис и дыни, текстиль. Центр — Ургенч.",
      industries: [
        "Туризм и гостиницы",
        "Сельское хозяйство",
        "Текстиль",
        "Торговля",
      ],
      places: ["Ургенч", "Хива", "Ханка", "Хазарасп"],
    },
    en: {
      summary:
        "Khorezm lies on the Amu Darya: tourism in Khiva, cotton, rice and melons, and textiles are the main industries. Its centre is Urgench.",
      industries: [
        "Tourism and hotels",
        "Agriculture",
        "Textiles",
        "Trade",
      ],
      places: ["Urgench", "Khiva", "Khanka", "Khazarasp"],
    },
  },
  "Qoraqalpog'iston": {
    uz: {
      summary:
        "Qoraqalpogʻiston — gʻarbdagi eng katta hudud: Qoʻngʻirot va Ustyurtda kimyo va gaz kimyosi, qishloq xoʻjaligi va qurilish. Markazi — Nukus.",
      industries: [
        "Kimyo va gaz kimyosi",
        "Qishloq xoʻjaligi",
        "Qurilish",
        "Savdo",
      ],
      places: ["Nukus", "Qoʻngʻirot", "Xoʻjayli", "Toʻrtkoʻl", "Beruniy"],
    },
    ru: {
      summary:
        "Каракалпакстан — крупнейшая территория на западе: химия и газохимия в Кунграде и на Устюрте, сельское хозяйство и строительство. Центр — Нукус.",
      industries: [
        "Химия и газохимия",
        "Сельское хозяйство",
        "Строительство",
        "Торговля",
      ],
      places: ["Нукус", "Кунград", "Ходжейли", "Турткуль", "Беруни"],
    },
    en: {
      summary:
        "Karakalpakstan is the largest territory, in the west: chemicals at Kungrad and on the Ustyurt plateau, farming and construction. Centre: Nukus.",
      industries: [
        "Chemicals and gas chemicals",
        "Agriculture",
        "Construction",
        "Trade",
      ],
      places: ["Nukus", "Kungrad", "Khodjeyli", "Turtkul", "Beruni"],
    },
  },
};

/** Exposed for the coverage test. */
export const REGION_GUIDES: Readonly<Record<string, Record<Loc, RegionGuide>>> =
  GUIDES;

/** The guide for a region key, in `locale` (Uzbek for an unknown one). */
export function regionGuide(
  locale: string,
  region: string | null | undefined,
): RegionGuide | null {
  const guide = region ? GUIDES[region] : undefined;
  if (!guide) return null;
  return guide[locale as Loc] ?? guide.uz;
}
