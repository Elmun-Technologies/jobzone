/**
 * Admin panel copy — Uzbek only, by design. The panel is an internal tool for
 * the technical team, so it deliberately lives outside next-intl (no ru/en
 * catalogs, no parity-test surface). Repeated labels live here; one-off page
 * copy may stay inline in the page components.
 */
export const adminStrings = {
  brand: "Yollla Admin",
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
    users: "Foydalanuvchilar",
    companies: "Kompaniyalar",
    jobs: "Eʼlonlar",
    reviews: "Sharhlar",
    reports: "Shikoyatlar",
    categories: "Kategoriyalar",
    telegramChannels: "Telegram kanallar",
    invite: "Vakansiya havolasi",
    products: "Mahsulotlar",
    blog: "Blog",
    wallet: "Hamyon",
    orders: "Buyurtmalar",
    subscriptions: "Obunalar",
    broadcast: "Xabarnoma",
    settings: "Sozlamalar",
    audit: "Jurnal",
  },
  invite: {
    hint:
      "Ish beruvchi bilan gaplashdingizmi (qoʻngʻiroq, Telegram, OLX eʼloni)? Vakansiyani uning uchun toʻldiring va havolani yuboring. Havola vakansiya joylash formasini toʻldirilgan holda ochadi: ish beruvchi tekshiradi, kiradi va oʻz kompaniyasi nomidan bir tugma bilan eʼlon qiladi. Hech narsa uning nomidan avtomatik joylanmaydi.",
    employerLanguage: "Ish beruvchining tili:",
    singleTitle: "Bitta vakansiya",
    singleHint: "Yulduzchali maydonlar shart — ularsiz eʼlon izlovchiga kam narsa aytadi.",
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
    bulkHint:
      "Google Sheets yoki Excelʼdan qatorlarni nusxalab qoʻying. Ustunlar tartibi: lavozim · kategoriya · shahar · maosh dan · maosh gacha · telefon · tavsif. Kategoriya nomi saytdagidek yozilsin. \"Hammasini nusxalash\" lavozim, telefon va havolani jadvalga qaytarish uchun beradi.",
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
      "asosiy kanal. Vakansiya soha va viloyat kanaliga darhol chiqadi, asosiy kanalga esa " +
      "har soatda bitta jamlanma post boʻlib chiqadi.",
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
        "Bot ulanmagan: serverda TELEGRAM_BOT_TOKEN yoʻq. @BotFather’da bot yarating, tokenni " +
        "Dokploy → yolla → supabase → Environment’ga qoʻying va stekni qayta deploy qiling. " +
        "Boshqa hech narsa kerak emas — webhook oʻzi ulanadi.",
      unreachable:
        "Bot holatini olib boʻlmadi: telegram-setup funksiyasi javob bermadi (backend yangilanmagan boʻlishi mumkin).",
      tokenInvalid: "Token notoʻgʻri yoki bekor qilingan — @BotFather’dan yangisini oling.",
      connected: "Ulangan",
      notConnected: "Ulanmagan",
      webhook: "Webhook",
      pending: (n: number) => `Navbatda ${n} ta yangilanish`,
      lastError: "Oxirgi xato",
      reconnect: "Qayta ulash",
      reconnected: "Bot qayta ulandi.",
      reconnectFailed: "Botni ulab boʻlmadi — tokenni va backend manzilini tekshiring.",
      howTo:
        "Kanal qoʻshish: botni kanalga admin qiling («Post yozish» huquqi bilan). Kanal pastdagi " +
        "«Yangi kanallar» roʻyxatida oʻzi paydo boʻladi.",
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
      "telefon raqamini koʻradi. Sayt va ilovada obuna sotuvi chiqmaguncha yoqmang.",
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
    userNotFound: "Bunday telefon yoki email bilan bitta foydalanuvchi topilmadi",
    periodsTitle: "Obuna davrlari",
    user: "Foydalanuvchi",
    period: "Davr",
    source: "Manba",
    sourceGateway: "Toʻlov",
    sourceWallet: "Hamyon",
    sourceAdmin: "Admin",
    stateRunning: "Amalda",
    stateQueued: "Navbatda",
    stateEnded: "Tugagan",
    stateCancelled: "Bekor qilingan",
    revoke: "Bekor qilish",
  },
} as const;
