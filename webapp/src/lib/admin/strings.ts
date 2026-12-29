/**
 * Admin panel copy — Uzbek only, by design. The panel is an internal tool for
 * the technical team, so it deliberately lives outside next-intl (no ru/en
 * catalogs, no parity-test surface). Repeated labels live here; one-off page
 * copy may stay inline in the page components.
 */
export const adminStrings = {
  brand: "Yolla Admin",
  panelTitle: "Boshqaruv paneli",
  loadError: "Maʼlumotlarni yuklab boʻlmadi",
  loadErrorHint:
    "Keyinroq qayta urinib koʻring yoki konsol loglarini tekshiring.",
  retry: "Qayta urinish",
  readKeyMissing: "Oʻqish kaliti sozlanmagan",
  readKeyMissingHint:
    "SUPABASE_SERVICE_ROLE_KEY oʻrnatilmagan — roʻyxatlar shu kalitsiz oʻqilmaydi.",
  comingSoon: "Tez kunda",
  save: "Saqlash",
  cancel: "Bekor qilish",
  confirm: "Tasdiqlash",
  confirmAsk: "Ishonchingiz komilmi?",
  search: "Qidirish",
  empty: "Hech narsa topilmadi",
  prev: "Oldingi",
  next: "Keyingi",
  actionFailed: "Amal bajarilmadi — qaytadan urinib koʻring",
  // Distinct from actionFailed: the enforcement call (JWT claim / auth ban)
  // needs SUPABASE_SERVICE_ROLE_KEY, which the panel can otherwise run
  // without (CLAUDE.md: "degraded on the anon client"). Silently no-op'ing a
  // revoke/suspend here would leave the target with real access while the
  // list shows them as revoked — see actions/admin/users.ts and
  // moderation.ts. Failing loudly instead means the admin knows to fix the
  // env instead of trusting a UI that lied.
  actionNeedsServiceKey:
    "Amal bajarilmadi: SUPABASE_SERVICE_ROLE_KEY sozlanmagan. Bu holat real ravishda oʻzgarmadi.",
  mod: {
    reasonPlaceholder: "Sabab (ixtiyoriy)",
    block: "Bloklash",
    unblock: "Blokdan chiqarish",
    suspend: "Toʻxtatish",
    unsuspend: "Tiklash",
    hide: "Yashirish",
    show: "Koʻrsatish",
    verify: "Tasdiqlash",
    unverify: "Tasdiqni bekor qilish",
    blocked: "Bloklangan",
    suspended: "Toʻxtatilgan",
    hidden: "Yashirilgan",
    active: "Faol",
    verified: "Tasdiqlangan",
    unverified: "Tasdiqlanmagan",
    seeker: "Ish izlovchi",
    employer: "Ish beruvchi",
    companyReviews: "Kompaniya sharhlari",
    workerReviews: "Ishchi sharhlari",
    methodLegalEntity: "Yuridik shaxs",
    methodLicensedAgency: "Litsenziyali agentlik",
    methodIdDocument: "Hujjat boʻyicha",
    methodManual: "Qoʻlda",
    admin: "Administrator",
    makeAdmin: "Admin qilish",
    revokeAdmin: "Administratordan olib tashlash",
  },
  nav: {
    label: "Admin boʻlimlari",
    groups: {
      overview: "Boshqaruv",
      moderation: "Moderatsiya",
      content: "Kontent",
      finance: "Moliya",
      system: "Tizim",
    },
    dashboard: "Dashboard",
    analytics: "Statistika",
    users: "Foydalanuvchilar",
    companies: "Kompaniyalar",
    companyClaims: "Kompaniya egaligi",
    jobs: "Eʼlonlar",
    reviews: "Sharhlar",
    verification: "Ishchi tekshiruvi",
    reports: "Shikoyatlar",
    categories: "Kategoriyalar",
    telegramChannels: "Telegram kanallar",
    import: "Eʼlon importi",
    invite: "Vakansiya havolasi",
    products: "Mahsulotlar",
    blog: "Blog",
    wallet: "Hamyon",
    orders: "Buyurtmalar",
    subscriptions: "Obunalar",
    broadcast: "Xabarnoma",
    settings: "Sozlamalar",
    integrations: "Integratsiyalar",
    audit: "Jurnal",
  },
  invite: {
    hint: "Ish beruvchi bilan gaplashdingizmi (qoʻngʻiroq, Telegram, OLX eʼloni)? Vakansiyani uning uchun toʻldiring va havolani yuboring. Havola vakansiya joylash formasini toʻldirilgan holda ochadi: ish beruvchi tekshiradi, kiradi va oʻz kompaniyasi nomidan bir tugma bilan eʼlon qiladi. Hech narsa uning nomidan avtomatik joylanmaydi.",
    employerLanguage: "Ish beruvchining tili:",
    singleTitle: "Bitta vakansiya",
    singleHint:
      "Yulduzchali maydonlar shart — ularsiz eʼlon izlovchiga kam narsa aytadi.",
    title: "Lavozim",
    category: "Kategoriya",
    city: "Shahar",
    salaryFrom: "Maosh (dan)",
    salaryTo: "Maosh (gacha)",
    schedule: "Ish jadvali",
    phone: "Telefon",
    nightShift: "Tungi smena bor",
    description: "Tavsif (ixtiyoriy)",
    make: "Havola yaratish",
    needs: "Yetishmaydi",
    copyLink: "Havola",
    copyMessage: "Xabar matni",
    copyAll: "Hammasini nusxalash",
    copied: "Nusxalandi",
    open: "Ochib koʻrish",
    bulkTitle: "Jadvaldan koʻp vakansiya",
    bulkPeriod: "Barcha qatorlar uchun toʻlov davri",
    bulkHint:
      'Google Sheets yoki Excelʼdan qatorlarni nusxalab qoʻying. Ustunlar tartibi: lavozim · kategoriya · shahar · maosh dan · maosh gacha · telefon · tavsif. Kategoriya nomi saytdagidek yozilsin. Umumiy toʻlov davrini tanlang. Kerak boʻlsa, har bir qatorda alohida oʻzgartiring. "Hammasini nusxalash" lavozim, telefon va havolani jadvalga qaytarish uchun beradi.',
    bulkCount: (ready: number, total: number) =>
      `${total} qatordan ${ready} tasi tayyor`,
  },
  categories: {
    newTitle: "Yangi kategoriya",
    editTitle: "Tahrirlash",
    name: "Nomi",
    slug: "Slug",
    slugHint:
      "Faqat kichik lotin harflar, raqamlar va tire (a-z, 0-9, -). Boshi va oxirida tire boʻlmasin.",
    icon: "Ikonka (emoji)",
    sortOrder: "Tartib raqami",
    active: "Faol",
    inactive: "Faol emas",
    activate: "Faollashtirish",
    deactivate: "Faolsizlantirish",
    add: "Qoʻshish",
    saveChanges: "Saqlash",
    bannerUrl: "Banner rasm havolasi",
  },
  telegramChannels: {
    newTitle: "Yangi kanal biriktirish",
    editTitle: "Tahrirlash",
    category: "Kategoriya",
    region: "Viloyat",
    allRegions: "Barcha viloyatlar",
    allCategories: "Barcha sohalar",
    daily: "Kunlik ishlar (kuniga yoki smenasiga haq)",
    chatId: "Kanal (@username yoki chat_id)",
    title: "Nomi (ixtiyoriy)",
    active: "Faol",
    inactive: "Faol emas",
    activate: "Faollashtirish",
    deactivate: "Faolsizlantirish",
    add: "Qoʻshish",
    saveChanges: "Saqlash",
    hint:
      "Botni kanalga admin qilib qoʻshing, soʻng shu yerda kategoriya va viloyat boʻyicha " +
      "biriktiring — yangi vakansiya ochilganda avtomatik shu kanalga post qilinadi. " +
      "Viloyat tanlanmasa, bu kategoriyaning barcha viloyatlari uchun zaxira kanal boʻladi. " +
      "«Barcha sohalar» + viloyat — viloyat kanali; «Barcha sohalar» + «Barcha viloyatlar» — " +
      "asosiy kanal. «Kunlik ishlar» — haqi kuniga yoki smenasiga toʻlanadigan ishlar kanali. Har bir ochiq vakansiya oʻziga mos hamma kanalga chiqadi, asosiy kanalga " +
      "esa barchasi. Yangi vakansiya bir-ikki daqiqada joylanadi. Kanal keyin qoʻshilsa, avvalgi " +
      "ochiq vakansiyalar ham navbat bilan, ovozsiz chiqadi (Telegram cheklovi: daqiqasiga " +
      "15 tagacha).",
    delivery: "Postlar",
    sent: (n: string, today: string) => `${n} ta joylangan, bugun ${today}`,
    queued: (n: string) => `Navbatda ${n} ta`,
    allSent: "Hammasi joylangan",
    failed: (n: string) => `${n} tasini Telegram qabul qilmadi`,
    lastSent: "Oxirgi post",
    deliveryError: "Telegram xatosi",
    deliveryErrorHint:
      "Har 10 daqiqada qayta urinib koʻriladi, vakansiyalar navbatda turadi.",
    lang: "Til",
    langUz: "Oʻzbekcha",
    langRu: "Ruscha",
    pendingTitle: "Yangi kanallar — tasdiqlash kutilmoqda",
    pendingHint:
      "Bot shu kanallarga admin qilib qoʻshildi va ular oʻzi roʻyxatga tushdi. Soha, viloyat " +
      "va tilni tanlab tasdiqlang — shundan keyin vakansiyalar kanalga chiqa boshlaydi. " +
      "Viloyat va til kanal nomidan taxmin qilingan, tekshirib oling. Tanimagan kanalni rad eting.",
    approve: "Tasdiqlash",
    dismiss: "Rad etish",
    addedAt: "Qoʻshilgan",
    lastStatus: "Bot holati",
    botLost: (status: string) =>
      status === "left" || status === "kicked"
        ? "Bot kanaldan chiqarilgan — post qilinmaydi"
        : "Botda post yozish huquqi yoʻq — post qilinmaydi",
    actions: "Amallar",
    bot: {
      title: "Telegram bot",
      notConfigured:
        "Bot ulanmagan: token kiritilmagan. @BotFather’da bot yarating va tokenni admin panelning " +
        "«Integratsiyalar» boʻlimiga qoʻying. Boshqa hech narsa kerak emas — webhook oʻzi ulanadi.",
      openIntegrations: "Integratsiyalarni ochish",
      unreachable:
        "Bot holatini olib boʻlmadi: telegram-setup funksiyasi javob bermadi (backend yangilanmagan boʻlishi mumkin).",
      tokenInvalid:
        "Token notoʻgʻri yoki bekor qilingan — @BotFather’dan yangisini oling.",
      connected: "Ulangan",
      notConnected: "Ulanmagan",
      webhook: "Webhook",
      pending: (n: number) => `Navbatda ${n} ta yangilanish`,
      lastError: "Oxirgi xato",
      reconnect: "Qayta ulash",
      reconnected: "Bot qayta ulandi.",
      reconnectFailed:
        "Botni ulab boʻlmadi — tokenni va backend manzilini tekshiring.",
      howTo:
        "Kanal qoʻshish: botni kanalga admin qiling («Post yozish» huquqi bilan). Kanal pastdagi " +
        "«Yangi kanallar» roʻyxatida oʻzi paydo boʻladi.",
    },
  },
  import: {
    hint:
      "Platforma shu yerda koʻrsatilgan ochiq manbalardan (Telegram kanallar, RSS lentalar, " +
      "saytdagi vakansiyalar roʻyxati) yangi eʼlonlarni oʻzi yigʻadi, matnni oʻqib vakansiyaga " +
      "aylantiradi va takrorlarini tashlab yuboradi. Hech narsa bosish shart emas: har bir manba " +
      "belgilangan vaqtda (odatda 30 daqiqada bir) oʻqiladi va vakansiya darhol chiqadi. Import " +
      "qilingan vakansiyada ish beruvchining telefoni yoki Telegram manzili berilgan boʻlsa, " +
      "ular ilovada va saytda koʻrsatiladi.",
    keyMissing:
      "Claude API kaliti kiritilmagan: postlar yigʻilyapti, lekin oʻqilmayapti («Navbatda» soni " +
      "oʻsib boradi). Kalitni «Integratsiyalar» boʻlimiga qoʻying — import oʻsha zahoti boshlanadi.",
    keyMissingLink: "Integratsiyalarni ochish",
    refused: {
      no_credit:
        "Import toʻxtab turibdi: Claude hisobida mablagʻ tugagan yoki xarajat limitiga yetilgan. " +
        "Hisobni toʻldirsangiz, navbatdagi postlar oʻzi oʻqiladi, hech biri yoʻqolmaydi.",
      invalid_key:
        "Import toʻxtab turibdi: Claude kaliti qabul qilinmayapti. Yangi kalitni «Integratsiyalar» boʻlimiga qoʻying.",
      no_access:
        "Import toʻxtab turibdi: hisobingizga tanlangan Claude modelidan foydalanish ruxsat etilmagan. " +
        "«Integratsiyalar» boʻlimida boshqa modelni tanlang.",
      busy: "Claude hozir vaqtincha javob bermayapti (limit yoki yuklama). Import oʻzi davom etadi.",
    },
    legal:
      "Faqat eʼlonlarini olishga ruxsat bor manbalarni qoʻshing: bu sizning yuridik qaroringiz. " +
      "Saytlarda robots.txt hurmat qilinadi, har vakansiyada manba koʻrsatiladi.",
    bulkTitle: "Manbalar qoʻshish",
    bulkHint:
      "Har qatorga bitta kanal yoki havola yozing — nechta boʻlsa ham. Turi oʻzi aniqlanadi: " +
      "@kanal yoki t.me/kanal — Telegram kanal; https havola — RSS lenta yoki vakansiyalar " +
      "roʻyxati sahifasi. Roʻyxatda bor manba qayta qoʻshilmaydi. Yopiq kanal (t.me/+…) " +
      "oʻqilmaydi: faqat ochiq kanallar.",
    bulkPlaceholder:
      "@ish_toshkent\nt.me/uzjobs\nhttps://example.uz/vakansiyalar",
    bulkAdd: "Hammasini qoʻshish",
    bulkResult: (added: number, existing: number, failed: number) =>
      [
        `${added} ta manba qoʻshildi`,
        existing ? `${existing} tasi roʻyxatda bor edi` : "",
        failed
          ? `${failed} ta qator manba emas (yopiq kanal, http yoki notoʻgʻri nom)`
          : "",
      ]
        .filter(Boolean)
        .join(" · "),
    newTitle: "Bitta manba, toʻliq sozlama bilan",
    kind: "Turi",
    kindTelegram: "Telegram kanal",
    kindRss: "RSS lenta",
    kindWeb: "Sayt sahifasi",
    handle: "Kanal (@username) yoki https havola",
    title: "Nomi (eʼlonda manba sifatida koʻrinadi)",
    region: "Standart viloyat",
    category: "Standart soha",
    none: "Yoʻq",
    interval: "Har necha daqiqada",
    autoPublish: "Tekshiruvsiz chiqarish",
    autoPublishHint:
      "Yoqilgan boʻlsa, vakansiya darhol chiqadi. Oʻchirilsa, bu manbaning har bir vakansiyasi " +
      "pastdagi navbatda tasdigʻingizni kutadi. Firibgarlik belgisi bor eʼlon (oldindan toʻlov, " +
      "pasport olib qolish va h.k.) har qanday holatda ham navbatga tushadi.",
    review: "Tekshiruv bilan",
    add: "Qoʻshish",
    sources: "Manbalar",
    sourcesFailing: (n: number) =>
      `${n} ta manbani oxirgi safar oʻqib boʻlmadi — ular roʻyxat boshida turibdi.`,
    lastRun: "Oxirgi oʻqish",
    never: "Hali oʻqilmagan",
    found: "yangi post",
    error: "Xato",
    on: "Yoqilgan",
    off: "Oʻchiq",
    activate: "Yoqish",
    deactivate: "Toʻxtatish",
    autoOn: "Oʻzi chiqsin",
    autoOff: "Tekshiruvga qoʻyish",
    remove: "Oʻchirish",
    stats: "Soʻnggi 24 soat",
    statNew: "Navbatda",
    statImported: "Vakansiya boʻldi",
    statNotVacancy: "Vakansiya emas",
    statDuplicate: "Takror",
    statFailed: "Xato",
    statStale: "3 kundan eski (oʻqilmadi)",
    queue: "Tasdiq kutayotgan vakansiyalar",
    queueHint:
      "Bu yerga faqat ikki xil vakansiya tushadi: «Tekshiruv bilan» qoʻyilgan manbadan kelgani " +
      "va firibgarlik belgisi topilgani. Qolgani oʻzi chiqadi. Chiqarilgan vakansiya hamma " +
      "joyda koʻrinadi va Telegram kanallaringizga ham joylanadi. Rad etilgani oʻchiriladi.",
    publish: "Chiqarish",
    reject: "Rad etish",
    openSource: "Manba",
    noSalary: "Maosh koʻrsatilmagan",
    failedTitle: "Oʻqib boʻlmagan postlar",
  },
  integrations: {
    hint:
      "Tashqi xizmatlarning barcha kalitlari va identifikatorlari shu yerda kiritiladi — " +
      "serverga kirish yoki qayta deploy qilish shart emas: saqlangan qiymat bir daqiqa " +
      "ichida hamma joyda ishlay boshlaydi. Maxfiy kalitni hech kim qayta oʻqiy olmaydi: " +
      "faqat oxirgi toʻrt belgisi koʻrinadi, uni almashtirish yoki olib tashlash mumkin. " +
      "Ochiq qiymatlar (hisoblagich raqami, tasdiqlash kodi) baribir sayt kodida " +
      "koʻrinadi, shuning uchun toʻliq koʻrsatiladi. Har bir oʻzgarish jurnalga yoziladi.",
    groups: {
      ai: {
        title: "Sunʼiy intellekt",
        hint: "Eʼlon importi, vakansiya va rezyume matnini yozib beruvchi AI.",
      },
      telegram: {
        title: "Telegram",
        hint: "Bot, kanallarga eʼlon chiqarish va telefon orqali kirish kodlari.",
      },
      messaging: {
        title: "Email xatlar",
        hint: "Bildirishnoma va xush kelibsiz xatlarini yuboruvchi xizmat.",
      },
      maps: {
        title: "Xaritalar (Yandex)",
        hint: "Saytdagi xaritalar va manzilni nuqtaga aylantirish.",
      },
      analytics: {
        title: "Analitika",
        hint:
          "Tashriflar va reklama natijasini oʻlchaydi. Hisoblagichlar faqat cookie’ga " +
          "rozilik bergan tashrifchilarda yuklanadi.",
      },
      seo: {
        title: "Qidiruv tizimlari (saytni tasdiqlash)",
        hint:
          "Saytga egalikni Google, Yandex va Bing’ga tasdiqlaydi: kod sahifa boshiga " +
          "<meta> teg boʻlib qoʻyiladi. Saqlagach, xizmat kabinetida «Tasdiqlash»ni bosing.",
      },
    },
    unavailable:
      "Integratsiyalar roʻyxatini oʻqib boʻlmadi: backend hali yangilanmagan boʻlishi mumkin " +
      "(Dokploy’da supabase stekini deploy qiling).",
    items: {
      anthropic_api_key: {
        title: "Claude API (Anthropic)",
        what:
          "Eʼlon importi (kanal va saytlardan yigʻilgan postlarni vakansiyaga aylantiradi), " +
          "vakansiya matnini yozib beruvchi AI va rezyumeni fayldan oʻqish shu kalit bilan " +
          "ishlaydi. Kalitsiz import postlarni yigʻadi, lekin oʻqimaydi; qolganlari oddiy " +
          "shablon bilan ishlaydi.",
        where:
          "Kalitni console.anthropic.com → API keys boʻlimida yarating (sk-ant-… bilan " +
          "boshlanadi). Hisobda mablagʻ boʻlishi kerak: har bir oʻqilgan post uchun haq olinadi.",
        field: "API kaliti",
        placeholder: "sk-ant-…",
        formatHint:
          "Bu Claude API kalitiga oʻxshamaydi: u sk-ant- bilan boshlanadi va ichida boʻsh joy boʻlmaydi.",
      },
      telegram_bot_token: {
        title: "Telegram bot",
        what:
          "Vakansiyalarni Telegram kanallaringizga chiqaradi, foydalanuvchilarga bildirishnoma " +
          "yuboradi va bot admin qilingan kanallarni oʻzi roʻyxatga oladi.",
        where:
          "@BotFather’da /newbot buyrugʻi bilan bot yarating va u bergan tokenni shu yerga " +
          "qoʻying (123456789:AA… koʻrinishida). Saqlangach webhook oʻzi ulanadi.",
        field: "Bot tokeni",
        placeholder: "123456789:AA…",
        formatHint:
          "Bu bot tokeniga oʻxshamaydi: u raqamlar, ikki nuqta va uzun kod koʻrinishida boʻladi (123456789:AA…).",
      },
      glm_api_key: {
        title: "GLM API (Z.ai)",
        what:
          "Ixtiyoriy zaxira. Rezyumedagi «Oʻzim haqimda» yordamchisi va kirmagan mehmon uchun " +
          "«AI bilan toʻldirish» shu kalit bilan ishlaydi; kalitsiz oddiy shablon chiqadi. " +
          "Kirgan ish beruvchining vakansiya matnini Claude yozadi.",
        where:
          "Kalitni z.ai (yoki open.bigmodel.cn) → API Keys boʻlimida yarating va shu yerga " +
          "qoʻying.",
        field: "API kaliti",
        placeholder: "API kaliti",
        formatHint:
          "Bu API kalitiga oʻxshamaydi: kalit bitta uzun kod boʻladi, ichida boʻsh joy boʻlmaydi.",
      },
      telegram_gateway_token: {
        title: "Telegram Gateway (kirish kodlari)",
        what:
          "Telefon raqami bilan kirishda tasdiqlash kodi SMS oʻrniga Telegram orqali " +
          "yuboriladi. Tokensiz kod yetkazilmaydi va telefon bilan kirib boʻlmaydi.",
        where:
          "gateway.telegram.org saytida hisob oching, balansni toʻldiring va API tokenini " +
          "oling. Bu bot tokeni emas — alohida xizmat.",
        field: "Gateway tokeni",
        placeholder: "Gateway tokeni",
        formatHint:
          "Bu tokenga oʻxshamaydi: token bitta uzun kod boʻladi, ichida boʻsh joy boʻlmaydi.",
      },
      resend_api_key: {
        title: "Resend (email)",
        what:
          "Bildirishnoma, xush kelibsiz va saqlangan qidiruv xatlari shu kalit bilan " +
          "yuboriladi. Kalitsiz xat yuborilmaydi — jurnalda «oʻtkazib yuborildi» deb qoladi.",
        where:
          "resend.com → API Keys boʻlimida kalit yarating (re_… bilan boshlanadi). Xat " +
          "yuboriladigan domen Resend’da tasdiqlangan boʻlishi kerak.",
        field: "API kaliti",
        placeholder: "re_…",
        formatHint:
          "Bu Resend kalitiga oʻxshamaydi: u bitta uzun kod boʻladi, ichida boʻsh joy boʻlmaydi.",
      },
      yandex_maps_key: {
        title: "Yandex Xaritalar (JavaScript API)",
        what:
          "Saytdagi xaritalar (bosh sahifa, xarita sahifasi, manzil tanlash) shu kalit " +
          "bilan Yandex’da chiziladi. Kalitsiz OpenStreetMap xaritasi koʻrsatiladi.",
        where:
          "developer.tech.yandex.ru yoki yandex.ru/maps-api/console’da «JavaScript API va " +
          "HTTP Geokoder» kalitini oling. Kalit sahifa kodida koʻrinadi — bu odatiy hol; " +
          "kabinetda uni sayt domeniga bogʻlab qoʻying.",
        field: "API kaliti",
        placeholder: "0a1b2c3d-4e5f-…",
        formatHint:
          "Bu Yandex kalitiga oʻxshamaydi: u harf, raqam va chiziqchalardan iborat boʻladi (0a1b2c3d-…).",
      },
      yandex_geocoder_key: {
        title: "Yandex Geokoder",
        what:
          "Vakansiya joylashtirishda manzil va xaritadagi nuqta bir-birini toʻldiradi: " +
          "yozilgan manzil xaritada topiladi, bosilgan nuqtaning manzili yoziladi. Kalit " +
          "faqat serverda ishlatiladi.",
        where:
          "developer.tech.yandex.ru’da «HTTP Geokoder» kalitini oling. U xaritalar kaliti " +
          "bilan bir xil boʻlishi ham mumkin.",
        field: "API kaliti",
        placeholder: "0a1b2c3d-4e5f-…",
        formatHint:
          "Bu Yandex kalitiga oʻxshamaydi: kalit bitta uzun kod boʻladi, ichida boʻsh joy boʻlmaydi.",
      },
      yandex_metrika_id: {
        title: "Yandex Metrika",
        what: "Faqat rozilik bergan foydalanuvchilarning ochiq sahifalardagi tashriflari hisoblanadi. Seans yozilmaydi.",
        where:
          "metrika.yandex.ru’da hisoblagich yarating va uning raqamini (masalan, " +
          "98765432) shu yerga yozing.",
        field: "Hisoblagich raqami",
        placeholder: "98765432",
        formatHint:
          "Hisoblagich raqami faqat raqamlardan iborat boʻladi (5–12 ta).",
      },
      google_analytics_id: {
        title: "Google Analytics 4",
        what: "Ochiq sahifalardagi tashriflar va tanlangan harakatlar faqat rozilik bilan hisoblanadi.",
        where:
          "analytics.google.com → Administrator → Maʼlumotlar oqimlari (Data streams) → " +
          "veb-oqim → Measurement ID (G-… bilan boshlanadi).",
        field: "Measurement ID",
        placeholder: "G-XXXXXXXXXX",
        formatHint:
          "Measurement ID G- bilan boshlanadi, keyin katta harf va raqamlar keladi (G-ABCD1234XY).",
      },
      meta_pixel_id: {
        title: "Meta Pixel (oʻchirilgan)",
        what: "Avvalgi sozlama saqlanadi. Sayt Meta Pixel’ni yuklamaydi.",
        where: "ID kiritish bu funksiyani yoqmaydi.",
        field: "Pixel ID",
        placeholder: "123456789012345",
        formatHint: "Pixel ID faqat raqamlardan iborat boʻladi (10–20 ta).",
      },
      google_site_verification: {
        title: "Google Search Console",
        what:
          "Saytga egalikni Google’ga tasdiqlaydi: shundan keyin Search Console’da qidiruv " +
          "statistikasi va indekslash xatolari koʻrinadi.",
        where:
          "search.google.com/search-console → «URL prefiksi» → tasdiqlash usuli «HTML " +
          'teg». Teg ichidagi content="…" qiymatini (faqat qoʻshtirnoq ichidagisini) ' +
          "shu yerga qoʻying.",
        field: "Tasdiqlash kodi",
        placeholder: "content qiymati",
        formatHint:
          'Faqat content="…" ichidagi kodni kiriting — butun <meta> tegini emas.',
      },
      yandex_verification: {
        title: "Yandex Vebmaster",
        what:
          "Saytga egalikni Yandex’ga tasdiqlaydi: Vebmaster’da qidiruv statistikasi va " +
          "indekslash holati koʻrinadi.",
        where:
          'webmaster.yandex.ru → sayt qoʻshish → «Meta-teg» usuli. content="…" ' +
          "ichidagi kodni shu yerga qoʻying.",
        field: "Tasdiqlash kodi",
        placeholder: "content qiymati",
        formatHint:
          'Faqat content="…" ichidagi kodni kiriting — butun <meta> tegini emas.',
      },
      bing_verification: {
        title: "Bing Webmaster Tools",
        what: "Saytga egalikni Bing’ga tasdiqlaydi (Bing qidiruvi va Copilot uchun).",
        where:
          "bing.com/webmasters → sayt qoʻshish → «HTML Meta Tag» usuli. msvalidate.01 " +
          'tegidagi content="…" qiymatini shu yerga qoʻying.',
        field: "Tasdiqlash kodi",
        placeholder: "content qiymati",
        formatHint:
          'Faqat content="…" ichidagi kodni kiriting — butun <meta> tegini emas.',
      },
    },
    state: {
      panel: "Kiritilgan",
      env: "Server sozlamasida",
      none: "Kiritilmagan",
    },
    savedLine: (tail: string, by: string | null, at: string) =>
      `Oxiri …${tail}${by ? ` · ${by}` : ""} · ${at}`,
    savedLinePublic: (by: string | null, at: string) =>
      `Saqlangan${by ? ` · ${by}` : ""} · ${at}`,
    envLine:
      "Kalit server sozlamasidan (Dokploy) olinmoqda. Shu yerda kiritsangiz, shu yerdagisi ishlatiladi.",
    envLinePublic:
      "Qiymat server sozlamasidan (Dokploy) olinmoqda. Shu yerda kiritsangiz, shu yerdagisi ishlatiladi.",
    save: "Saqlash va tekshirish",
    replace: "Almashtirish va tekshirish",
    saveOnly: "Saqlash",
    replaceOnly: "Almashtirish",
    check: "Tekshirish",
    remove: "Olib tashlash",
    removeConfirm: "Ha, olib tashlansin",
    empty: "Kalitni kiriting.",
    rejected:
      "Xizmat bu kalitni qabul qilmadi — saqlanmadi. Kalit toʻliq nusxalanganini va bekor " +
      "qilinmaganini tekshiring.",
    cleared: "Kalit olib tashlandi.",
    clearedPublic: "Qiymat olib tashlandi.",
    emptyPublic: "Qiymatni kiriting.",
    saved: "Saqlandi.",
    savedPlain: "Saqlandi — bir daqiqa ichida hamma joyda qoʻllanadi.",
    checkResult: {
      ok: "Kalit ishlayapti.",
      okBot: (bot: string) => `Kalit ishlayapti: ${bot}. Webhook ulandi.`,
      invalid_key:
        "Xizmat bu kalitni qabul qilmayapti: u notoʻgʻri yoki bekor qilingan. Yangisini kiriting.",
      no_credit:
        "Kalit toʻgʻri, lekin Anthropic hisobida mablagʻ yoʻq. console.anthropic.com → Billing " +
        "boʻlimida hisobni toʻldiring — shundan keyin hech narsa qilish shart emas.",
      no_access:
        "Kalit toʻgʻri, lekin unga kerakli modeldan foydalanishga ruxsat berilmagan. Anthropic " +
        "konsolida kalitning ish maydoni (workspace) va model ruxsatlarini tekshiring.",
      rate_limited:
        "Kalit toʻgʻri; hisob hozir soʻrovlar limitiga yetgan. Bir ozdan keyin oʻzi davom etadi.",
      unreachable:
        "Hozir tekshirib boʻlmadi: xizmat javob bermadi. Birozdan keyin «Tekshirish»ni bosing.",
      error:
        "Xizmat kutilmagan javob qaytardi. Birozdan keyin «Tekshirish»ni bosing.",
      unknown:
        "Tekshirib boʻlmadi: tekshiruvchi funksiya javob bermadi (backend yangilanmagan " +
        "boʻlishi mumkin).",
    },
    model: {
      title: {
        agents: "Claude modeli: agentlar",
        import: "Claude modeli: eʼlon importi",
      },
      hint: {
        agents:
          "AI suhbat va baholash, rezyume agenti, Telegramdagi ish beruvchi boti va vakansiya " +
          "matnini yozish shu model bilan ishlaydi. Kuniga nisbatan kam soʻrov boʻladi, shuning " +
          "uchun kuchli model arziydi. Tanlangani bir daqiqa ichida qoʻllanadi.",
        import:
          "Manbalardan yigʻilgan har bir postni shu model oʻqiydi. Kuniga mingdan ortiq post " +
          "boʻlgani uchun Claude hisobidagi xarajatni asosan shu tanlov belgilaydi.",
      },
      current: "Hozir",
      what: {
        "claude-opus-5-6":
          "Eng kuchlisi: murakkab suhbat, baholash va aralash tilli matnlar uchun. Anthropic " +
          "bu model soʻrovlarini 30 kun saqlaydi.",
        "claude-sonnet-5-6":
          "Kuchli va tez; narxi Opus’nikidan ikki baravar past.",
        "claude-opus-5-5": "Oldingi avlod Opus, narxi bir xil.",
        "claude-sonnet-5-5": "Oldingi avlod Sonnet, narxi bir xil.",
        "claude-haiku-5-5":
          "Eng arzon va tez. Murakkab eʼlonlarda koʻproq xato qilishi mumkin — " +
          "almashtirgach, bir kun import natijalarini koʻzdan kechiring.",
      },
      price: (input: string, output: string) =>
        `1\u00a0mln token: kirish $${input}, chiqish $${output}`,
      perPosts: (usd: string) => `≈\u00a0$${usd} har 1\u00a0000 post uchun`,
      estimateNote:
        "Post narxi taxminiy (bir post ≈\u00a02\u00a0000 kirish va 600 chiqish tokeni) va faqat " +
        "modellarni solishtirish uchun. Aniq summa: console.anthropic.com → Usage.",
      save: "Modelni saqlash",
      saved: (name: string) => `Endi ${name} ishlatiladi.`,
      nokey:
        "Kalit hali kiritilmagan: model kalit saqlangach ishlay boshlaydi.",
      denied: (name: string) =>
        `${name} saqlanmadi: Anthropic hisobingizga bu modeldan foydalanish ruxsat ` +
        "etilmagan. Konsolda kalitning ish maydoni (workspace) ruxsatlarini tekshiring.",
    },
  },
  settings: {
    bannerTitle: "Sayt eʼloni (banner)",
    bannerHint:
      "Yoqilganda sayt tepasida barcha sahifalarda koʻrinadi — texnik ishlar " +
      "yoki muhim xabar uchun. Boʻsh matn — banner koʻrinmaydi.",
    enabled: "Yoqilgan",
    message: "Matn",
    tone: "Koʻrinishi",
    toneInfo: "Oddiy (koʻk)",
    toneWarning: "Ogohlantirish (sariq)",
    save: "Saqlash",
    saved: "Saqlandi",
    reportTitle: "Kunlik hisobot (Telegram)",
    reportHint:
      "Har kuni soat 8:30 da kechagi kun hisoboti Yolla botidan keladi: tashriflar, " +
      "yangi odamlar, arizalar, pul va bugun eʼtibor kerak boʻlgan ishlar. " +
      "Dushanba kuni hafta yakuni ham qoʻshiladi. Telegrami ulangan har bir admin oladi. " +
      "Kanallar yoki eʼlon importi toʻxtab qolsa, ogohlantirish ham shu botdan keladi.",
    reportOn: "Hisobot yoqilgan",
    reportOff: "Hisobot oʻchirilgan",
    reportTurnOn: "Yoqish",
    reportTurnOff: "Oʻchirish",
    reportLinked:
      "Telegramingiz ulangan. Botga /hisobot deb yozsangiz, hisobot darhol keladi; /hisobot bugun — bugungi kun.",
    reportNotLinked: "Sizning Telegramingiz ulanmagan, hisobot va ogohlantirishlar botdan kelmaydi.",
    reportLink: "Telegramni ulash",
    reportMissing:
      "Baza hali yangilanmagan: Dokployʼda yolla → supabase uchun Deploy bosing.",
  },
  broadcast: {
    title: "Xabar sarlavhasi",
    body: "Xabar matni",
    audience: "Kimga",
    audienceAll: "Barcha foydalanuvchilar",
    audienceSeekers: "Ish izlovchilar",
    audienceEmployers: "Ish beruvchilar",
    city: "Shahar (ixtiyoriy)",
    cityHint: "Boʻsh qoldirilsa — barcha shaharlar",
    send: "Yuborish",
    sendEmail: "Email orqali ham yuborilsin",
    sendEmailHint:
      "Belgilansa, xabar Yolla brendidagi xat sifatida pochtaga ham boradi — " +
      "faqat marketing xatlariga rozilik bergan foydalanuvchilarga.",
    sentOne: "Xabar yuborildi",
    sentCount: "ta foydalanuvchiga yuborildi",
    reach: "Qamrov",
    hint:
      "Xabar ilova ichidagi bildirishnoma sifatida yetkaziladi va (ulangan boʻlsa) " +
      "Telegram/push orqali ham boradi. Bir marta yuborishda eng koʻpi 5000 kishi — " +
      "kattaroq boʻlsa shahar boʻyicha toraytiring.",
  },
  finance: {
    company: "Kompaniya",
    amount: "Summa",
    status: "Holat",
    kind: "Turi",
    description: "Izoh",
    created: "Yaratilgan",
    pending: "Kutilmoqda",
    completed: "Tugallangan",
    cancelled: "Bekor qilingan",
    paid: "Toʻlangan",
    refunded: "Qaytarilgan",
    approve: "Tasdiqlash",
    reject: "Bekor qilish",
    markPaid: "Toʻlangan deb belgilash",
    refund: "Qaytarish",
    kindTopup: "Toʻldirish",
    kindSpend: "Sarflangan",
    kindRefund: "Qaytarilgan",
    kindBonus: "Bonus",
    product: "Mahsulot",
    price: "Narxi (soʻm)",
    duration: "Muddati (kun)",
    products: "Mahsulotlar narxi",
    manualCreditTitle: "Qoʻlda pul kiritish / yechish",
    manualCreditHint:
      "Ijobiy summa — kirim (bonus, xayrixoh qaytarish). Manfiy — chiqim (hisobdan chiqarish, tuzatish).",
    companyId: "Kompaniya ID",
    companyIdHint: "Jadvaldagi qatordan yoki /admin/companies dan nusxa oling",
    reason: "Sabab (majburiy)",
    submit: "Amalga oshirish",
  },
  subscriptions: {
    switchTitle: "Obunalar tizimi",
    switchHint:
      "Oʻchiq boʻlsa — hech narsa cheklanmaydi va obuna sotilmaydi. Yoqilganda " +
      "premium vakansiyalarga (maoshi chegaradan yuqori yoki Pro ish beruvchiniki) " +
      "obunasi yoʻq izlovchi belgilangan soatdan keyingina ariza bera oladi va " +
      "telefon raqamini koʻradi. Saytda sotuv tayyor (/tariflar); ilovada hali yoʻq.",
    enabled: "Yoqilgan",
    premiumSalary: "Premium maosh chegarasi (soʻm/oy)",
    earlyAccessHours: "Erta kirish muddati (soat)",
    usdRate: "1 USD kursi (soʻm)",
    saved: "Saqlandi",
    plansSeeker: "Ish izlovchi tariflari",
    plansEmployer: "Ish beruvchi tariflari",
    plan: "Tarif",
    price: "Narxi (soʻm/oy)",
    gives: "Nima beradi",
    active: "Sotuvda",
    free: "Bepul",
    editEntitlements: "Imkoniyatlarni tahrirlash (JSON)",
    entitlementsHint:
      "true — yoqilgan; son — oylik limit; -1 — cheksiz. Kalit nomlarini oʻzgartirmang.",
    grantTitle: "Obunani qoʻlda berish",
    grantHint:
      "Sinov davri, hamkor yoki qoʻllab-quvvatlash uchun. Toʻlov olinmaydi, sabab jurnalga yoziladi.",
    userContact: "Telefon yoki email",
    days: "Kun",
    grant: "Berish",
    granted: "Obuna berildi",
    userNotFound:
      "Bunday telefon yoki email bilan bitta foydalanuvchi topilmadi",
    periodsTitle: "Obuna davrlari",
    user: "Foydalanuvchi",
    period: "Davr",
    source: "Manba",
    sourceGateway: "Toʻlov",
    sourceWallet: "Hamyon",
    sourceAdmin: "Admin",
    sourceTrial: "Bepul sinov",
    trialDays: "Bepul sinov (kun)",
    trialHint:
      "0 — sinov yoʻq. Sinov bir odamga bir marta, hech qachon obunasi boʻlmaganlarga.",
    promoTitle: "Promokodlar",
    promoHint:
      "Chegirma foizda (1–99). Toʻliq bepul berish uchun «Obunani qoʻlda berish»dan foydalaning. " +
      "Bir odam bir kodni bir marta ishlatadi; ishlatish toʻlov oʻtganda sanaladi.",
    promoCode: "Kod",
    promoPercent: "Chegirma, %",
    promoAudience: "Kim uchun",
    promoAny: "Hamma",
    promoPlan: "Tarif",
    promoAnyPlan: "Har qanday pullik tarif",
    promoMax: "Limit (boʻsh — cheksiz)",
    promoUntil: "Amal qiladi (sana, boʻsh — muddatsiz)",
    promoNote: "Izoh",
    promoCreate: "Saqlash",
    promoUses: "Ishlatildi",
    promoOn: "Faol",
    promoOff: "Oʻchiq",
    promoDisable: "Oʻchirish",
    promoEnable: "Yoqish",
    promoEmpty: "Hali promokod yoʻq.",
    promoSaved: "Promokod saqlandi",
    promoVisibility: "Tariflar sahifasi",
    promoPublicHint:
      "Yangi kod yashirin. Eʼlon qilsangiz, kodni hamma koʻrishi mumkin. Obunalar yoqilganda har bir tarif uchun foydalanuvchiga mos eng katta chegirma, yangi narx va qolgan vaqt koʻrsatiladi. Kodni oʻchirsangiz yoki chegirma shartlarini oʻzgartirsangiz, uni qayta eʼlon qiling.",
    promoPublic: "Ommaviy",
    promoPrivate: "Yashirin",
    promoExpired: "Muddati tugagan",
    promoPublish: "Eʼlon qilish",
    promoHide: "Yashirish",
    promoPublishConfirm: "Kod hammaga ochilsinmi?",
    promoHideConfirm: "Kod yashirilsinmi?",
    promoNotEligible: "Kodni yoqing va amal qilish muddatini belgilang.",
    promoVisibilitySaved: "Promokodning koʻrinishi yangilandi.",
    aiTitle: "AI saralash",
    aiHint:
      "Yoqilganda ish beruvchi vakansiyasida nomzodlarni test va AI suhbatdan " +
      "oʻtkaza oladi (Sotuvchi / kassir, Call-markaz). Har bir suhbat Claude " +
      "kaliti hisobidan ishlaydi (Integratsiyalar). Oʻchirilsa, yangi arizalar " +
      "saralanmaydi; boshlangan saralashlar oxirigacha boradi.",
    aiPilot: "Obunalar oʻchiq paytdagi oylik suhbat limiti",
    aiPacks: "Paketlar (soni=narxi, soʻm)",
    aiPacksHint:
      "Obunalar yoqilganda oylik limit tarifning ai_screening qiymatidan " +
      "olinadi (Business 20, Pro 60). Paket Hamyondan sotiladi va muddati " +
      "tugamaydi. Test bepul, limitga kirmaydi.",
    stateRunning: "Amalda",
    stateQueued: "Navbatda",
    stateEnded: "Tugagan",
    stateCancelled: "Bekor qilingan",
    revoke: "Bekor qilish",
  },
} as const;
