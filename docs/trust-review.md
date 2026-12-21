# Yolla • ma’lumotlar, xavfsizlik va foydalanuvchi yo‘li

**2026-yil 21-dekabr** · Kod, migratsiyalar va ajratilgan sinov muhiti. Asosiy versiya `6042d78`. Haqiqiy hisob, mijoz rezyumesi yoki ishlayotgan server tekshiruvda ishlatilmadi.

**Qaror.** Maxfiylik bo‘yicha tuzatishlarni avval sinov muhitida tekshirish, qonuniy asosi tasdiqlanmagan yangi ma’lumot oqimlarini yoqmaslik kerak. Server konfiguratsiyasi, shartnomalar va real zaxiralar ko‘rilmadi. Huquqshunos va operator quyidagi ochiq masalalarni alohida tasdiqlashi kerak.

## Birinchi navbatdagi qarorlar

| Ustuvorlik | Kim tekshiradi | Nima talab etiladi | Yakunlanganini ko‘rsatuvchi dalil |
|---|---|---|---|
| P0 | Operator va huquqshunos | Asosiy server Contabo, Germaniya. Har bir xorijiy oqim uchun uzatish va saqlash shartlarini alohida baholash. Mahalliy saqlash talab etiladigan toifalarni ajratish. | Davlatlar ro‘yxati yoki mos kafolatlar, imzolangan shartnoma va ilovalar, istisno yoki reyestr hujjati, mas’ul shaxs. |
| P0 | Infratuzilma rahbari | Baza, fayllar, log, zaxira, snapshot va tiklash nusxalarining mamlakati, subpudratchi, shifrlash, kalitga kirish va muddatini tasdiqlash. | Provayder sozlamasi, kirishlar ro‘yxati, tiklash sinovi. Qayta tiklash o‘chirilgan hisobni qaytarmasligi kerak. |
| P0 | Mahsulot va huquqshunos | 16–17 yoshdagilar uchun qonuniy vakilning yozma roziligini olish va tekshirish. Barcha kirish usullarida xabarnoma va rozilik dalilini saqlash. | Telefon, ijtimoiy va email orqali kirishda sinov. Zarur rozilik tasdiqlanmaguncha ushbu guruhning ma’lumotlarini qabul qilmaslik tartibi. |
| P0 | Maxfiylik uchun mas’ul xodim | Eski profillarda `is_open_to_work=true` avval avtomatik bo‘lgan. Oldingi tanlov haqidagi dalillarni tekshirish, dalilsiz profillardan yangi ruxsat olish. | Ruxsatning maqsadi, hujjat versiyasi, vaqt va qaytarilganlik qaydi. Hozirgi migratsiya eski tanlovlarni o‘zgartirmaydi. |
| P1 | Mijozlarga yordam va huquqshunos | Uchinchi shaxsga berish haqida xabarnoma, ma’lumotni ko‘rish, tuzatish, cheklash, o‘chirish va qarorni qayta ko‘rish tartibini amalda bajarish. | Sinov murojaati, yozma javob, muddat va yetkazilganlik qaydi, istisno sababi. |
| P1 | Ishga qabul qilish va moderatsiya | Eski vakansiyalar, erkin matn, agentlar olib kelgan kontaktlar, AI bahosi va ish beruvchi qarorlarini tekshirish. | Ko‘rib chiqilgan e’lonlar, e’tiroz yo‘li, tuzatish yoki olib tashlash tasdig‘i. |

**Operator.** Foydalanuvchi ko‘rsatgan [Orginfo kartasi](https://orginfo.uz/ru/organization/11f8bf199728/) bo‘yicha “ELECTRA X” MChJ, STIR 310613631. Toshkent shahri, Yashnobod tumani, Semurg‘ MFY, Parkent ko‘chasi, 30V-uy. Saytning xizmat manzili [support@yollla.uz](mailto:support@yollla.uz). Ro‘yxatdan o‘tganlik guvohnomasi, amaldagi manzil, ish vaqti va pochtaga kelish-ketishni operator tekshiradi. Server joylashuvi egasidan olindi. Orginfo’dagi jismoniy shaxs kontaktlari saytda takrorlanmadi.

## Ma’lumot yo‘li

| Jarayon va maqsad | Ma’lumot va oluvchi | Tanlov va saqlash chegarasi |
|---|---|---|
| Kirish va hisobni yuritish | Telefon, email, login identifikatori, sessiya. Mustaqil Supabase, tanlansa Google, Apple yoki Telegram. | Kerakli maydonlar kirish usuliga bog‘liq. Yangi hisob ochilishi, yosh va server joyi haqida xabar beriladi. Rozilik versiyasining barcha usullardagi tarixi hali yo‘q. |
| Ish qidirish va taklif | Kasb, tajriba, ko‘nikmalar, istalgan hudud, shahar, ism va surat. Mos ish beruvchi hamda ariza yuborilgan vakansiya egasi. | Yangi foydalanuvchida taklif olish o‘chiq. Ish qidirish, taklif olish va ariza berish alohida harakatlar. Taklif yuborishda server tanlovni qayta tekshiradi. |
| Hudud, xarita va yo‘l | Qurilmadagi GPS, saralashga 0,01 daraja aniqligidagi nuqta, ixtiyoriy saqlangan uy. Xarita xizmatlari Yandex yoki OpenStreetMap, yo‘l uchun Yandex. | Avtomatik hudud vebda 30 daqiqagacha, qo‘lda tanlangan hudud 180 kungacha. Qurilmadagi saqlangan uy nuqtasi aniq bo‘lishi mumkin. Yo‘l ochilganda boshlang‘ich nuqta yaxlitlanadi. Xarita plitkalari ham hududni taxmin qilishga imkon beradi. |
| Ish beruvchiga uy hududini ko‘rsatish | Alohida ruxsat bilan faol arizani qabul qilgan vakansiya egasiga yaxlitlangan hudud. | Oldingi faol arizalarga ham taalluqli. Ariza qaytarilsa, vakansiya yopilsa yoki ruxsat bekor qilinsa keyingi o‘qish to‘xtaydi. Oldin olingan nusxalarni qaytarib bo‘lmaydi. |
| Rezyume, suhbat va matn yordamchisi | Fayllar Supabase Storage’da. Tanlangan vazifaga ko‘ra Anthropic PDF, suhbat javoblari, kasb yoki ko‘nikma va e’lon matnini, Z.ai esa matn tuzish uchun tanlangan ma’lumotni olishi mumkin. | PDF yuborish va veb matni uchun alohida tanlov bor. Qo‘lda to‘ldirish mumkin. Niqoblash hamma shaxsiy ma’lumotni ajratmaydi. Suhbatning 72 soatlik oynasi tugaganda yozuv va ball avtomatik o‘chmaydi. Tashqi saqlash muddatini shartnomadan tekshirish kerak. |
| Ariza, xabar va sharh | Rezyume va javoblar ish beruvchiga, yozishmalar qatnashchilarga, ochiq sharh va muallif ismi boshqa foydalanuvchilarga ko‘rinadi. | Suhbat ochishning o‘zi yopiq profilni bermaydi. Yashirilgan sharh yoki bloklangan kompaniya orqali muallif kartasi ochilmaydi. |
| Agent, kompaniya va vakolat | Ochiq sahifa, vakansiya, kontaktlar, tasdiqlash dalillari. Vakolatni menejer tekshiradi. | Hujjatlarni faqat vakolatli tekshiruvchiga ochish, manba va yangilanish sanasini ichki hisobda saqlash, ortiqcha shaxsiy kontaktni olib tashlash. Tarqatish huquqini alohida tekshirish. |
| Bildirishnoma va to‘lov | Tanlangan kanalda Firebase/APNs, Resend yoki Telegram token, manzil va xabarni olishi mumkin. To‘lov xizmatiga buyurtma, summa va holat uzatiladi. | Qurilma ruxsati, kanal va reklama roziligini ajratish. Tarmoqsiz chiqishda eski token bekor bo‘lganini tekshirish kerak. Yetkazilgan xabar va zarur moliyaviy hujjatlarda alohida saqlash tartibi mavjud bo‘lishi kerak. |
| O‘lchov va xatolar | Ruxsatli ochiq yo‘nalishlarda sozlangan GA, Yandex Metrika, PostHog, Vercel va brauzer Sentry. Server va mobil xatolari alohida. | Rad etish va qaytarib olish, DNT/GPC hisobga olinadi. Sayt seans yozmaydi, Meta Pixel yuklamaydi. Server hisobotlari alohida DSN bilan ishlaydi. Uchinchi tomon tarmoq so‘rovida IPni ko‘rishi mumkin. Har bir SDK va muddatni haqiqiy chiqariladigan versiyada tasdiqlash kerak. |

## Huquqiy tekshiruv uchun asoslar

2026-yil 21-dekabrda LexUZ’dagi amaldagi matnlar ko‘rildi. Quyidagi bandlar operatorning huquqiy xulosa olishi va qarorlarni hujjatlashtirishi uchun.

- [O‘RQ-547, 10, 15, 17–21, 27¹ va 31-moddalar](https://lex.uz/docs/-4396419). Har bir maqsad uchun zarur maydon va asosni, masalan, shartnomani bajarish yoki qaytarib olinadigan ixtiyoriy rozilikni qayd etish kerak. Ochiq manba shaxsiy kontaktni istalgan maqsadda qayta nashr etish vakolatini bermaydi.
- **Germaniya va boshqa davlatlar.** 15-moddadagi transchegaraviy uzatish talabi hamda 27¹-moddadagi saqlash va ishlov berish sharti alohida tekshiriladi. 2026-yil 26-martdagi O‘RQ-1125 tahririda biometrik, genetik hamda O‘zbekistonda faoliyat yurituvchi telekommunikatsiya operatorlarining jismoniy shaxs bo‘lgan abonentlari ma’lumotlari O‘zbekistonda saqlanishi shart. Surat, ovoz, tanishtiruv videosi va rezyume tarkibi hamda ulardan shaxsni aniqlashda foydalanish usulini 26-modda bilan birga baholash zarur. 20-moddaning reyestr talabi va istisnolarini ma’lumot toifasi bo‘yicha tekshirish kerak.
- **Boshqa toifalar** uchun 27¹-moddadagi yo‘llardan kamida birini tasdiqlash lozim. Bular teng himoya ta’minlovchi davlat sifatida tan olinishi, vakolatli organ talablariga mos standart shartnomaviy shartlar yoki majburiy korporativ qoidalarga amal qilish, yoxud tasdiqlangan ro‘yxatdagi xalqaro standartlarga rioya qilish. 15-modda bo‘yicha tegishli himoya yoki aniq istisno, jumladan tegishli vaziyatda uzatishga rozilik tekshiriladi. Umumiy belgi, Germaniyadagi ijara yoki GDPR bandining o‘zi bu shartlarni isbotlamaydi. Germaniya maqomi va reyestr raqami tasdiqlanmagan.
- **Yosh va qarorlar.** O‘RQ-547 21-moddasida voyaga yetmaganlar uchun ota-ona yoki qonuniy vakilning yozma roziligi, shu jumladan elektron hujjat nazarda tutilgan. [Mehnat kodeksining 4 va 118-moddalari](https://lex.uz/docs/-6257288) bo‘yicha odatda 16 yoshdan ishga olish, ayrim yengil ishlarga 15 yoshdan maxsus shartlar bilan ruxsat etilishi shaxsiy ma’lumot roziligini almashtirmaydi. Ishning obyektiv talablarini hujjatlashtirish kerak. Jins, yosh yoki yashash joyi avtomatik rad etish mezoniga aylanmasin. Yaqinlik tartiblashni o‘zgartiradi, boshqa hudud ham ochiq. O‘RQ-547 24-moddasi bo‘yicha shaxsga huquqiy ta’sir ko‘rsatadigan avtomatik qarorlar alohida ko‘rib chiqiladi. AI bali bo‘yicha inson ishtirokida qayta ko‘rish yo‘lini ta’minlash kerak.
- **Murojaat.** 22–23, 27–28, 30–31-moddalar bo‘yicha maqsadlar, huquqlar, oluvchilar, maxfiylik va kirishni tushuntirish kerak. 23-moddada ma’lumot bazaga kiritilganda yozma xabardor qilish va uchinchi shaxsga berilsa uch kun ichida yozma xabar berish talabi mavjud. Davlat organining o‘z vakolatlari, tarixiy/statistik/sotsiologik/ilmiy maqsadlar va hamma foydalanishi mumkin bo‘lgan manbalarga oid istisnolarni har bir holatda tekshirish kerak. Oddiy havola barcha yozma xabarlar yetkazilganini isbotlamaydi.
- [Iste’molchilar huquqlari, 5, 6, 21 va 29-moddalar](https://lex.uz/docs/-4704). Narx, muddat, xizmat ko‘rsatuvchi va murojaat yo‘lini xariddan avval ko‘rsatish kerak. Majburiy huquqlarni cheklovchi mutlaq pul qaytarmaslik yoki faqat bitta shaharda sudlashish shartlari chiqarildi. Amaldagi to‘lov provayderi, qaytarish amaliyoti va ommaviy ofertani mutaxassis tekshiradi.

## Kundalik ish tartibi

1. Murojaat kelgan vaqt, talab, mas’ul, huquqiy muddat va holatni yopiq reyestrga kiriting. Hisobga bog‘langan kanal orqali shaxsni zarur darajada tekshiring. Parol, SMS kod yoki to‘liq pasportni oddiy email orqali so‘ramang.
2. Noto‘g‘ri ma’lumot tarqalishini vaqtincha cheklang. Qaysi ariza, kontakt yoki nusxa kimga berilganini aniqlang. Talabga qarab tuzating, cheklang, yo‘q qiling yoki saqlash uchun qolgan mustaqil qonuniy asos va muddatni ko‘rsating. O‘zgartirish va to‘ldirish uchun uch kunlik talabni, har bir boshqa murojaat muddatini o‘z moddasiga ko‘ra tekshiring.
3. O‘chirish vaqtida saqlash servisidagi avatarlar, videolar, rezyume, sertifikatlar va egasi tasdiqlangan chat fayllari bo‘lib-bo‘lib tozalanadi. Xatoda hisob qoladi, foydalanuvchi qayta urinadi. Tozalangan fayllar qayta urinish bilan tiklanmaydi. 5 000 fayldan ko‘p hisobga bir necha urinish kerak bo‘lishi mumkin.
4. Umumiy kompaniya fayllari, egasi noma’lum chat ilovalari, to‘lovlar, tashqi xizmatlar va zaxiralarni alohida tekshiring. Har bir nusxaga mas’ul va zarur muddat belgilang. Javobda bajarilgan ishni va saqlanishi zarur istisnolarni yozing. Noqonuniy kirish gumonida kirishni cheklang, minimal dalilni saqlang, maxfiylik mas’uli bilan xabarnoma talabini baholang.

## Foydalanuvchi yo‘li (CJM)

| Yo‘l | To‘siq va yechim | Qanday tekshiriladi |
|---|---|---|
| Mehmon → hudud → qidiruv → vakansiya | Joylashuvga ruxsat bermasdan ham hududni tanlash mumkin. Kartaning havolasi, saqlash va ariza tugmalari mustaqil. Xarita ekran yaqinida yuklanadi. | Toshkent va Buxoro, bo‘sh natija, klaviatura, sekin tarmoq va xaritada boshqa hududga o‘tish. |
| Vakansiya → kirish → rezyume → ariza | Ilova kirishdan so‘ng tanlangan vakansiyaga qaytadi. Rezyume yuklanmasa qayta olish, yopiq ishda boshqa vakansiyaga qaytish mumkin. | Mehmon va ikki xil rol, internet uzilishi, takroriy bosish va yopilgan vakansiya. |
| Ariza → natija → keyingi qadam | Vebdagi uch tugma bitta holatni o‘qiydi. Ilovada yuborilgan arizaning holatiga o‘tish mumkin. | Takroriy ariza yo‘qligi, qayta kirish, rad javobi va qaytarib olish. |
| Kompaniya → vakolat → e’lon → nomzod | Mavjud profilga da’vo menejerda tekshiriladi. Yangi e’lonlar uchun yosh va jins afzalligi bekor qilinadi. Nomzodga taklif berishdan oldin ruxsat qayta tekshiriladi. | Tasdiqlanmagan vakil, yashirilgan sharh, qaytarilgan ruxsat va yangi chat. |
| Maxfiylik → ruxsatni o‘zgartirish → chiqish yoki o‘chirish | Takliflar va uy hududi mustaqil. Saqlash xatosida tugma oldingi holatga qaytadi. Egasi noma’lum eski mahalliy sozlamalar tozalanishi mumkin. | Bir qurilmada ikki hisob, eski ochiq oyna, tarmoqsiz chiqish, saqlash xatosi va qayta urinish. |

**Pilot o‘lchovlari.** Hudud kesimida natijasiz qidiruv ulushi, ishga kirishdan ariza yuborishgacha yakunlash ulushi, javobgacha median vaqt, takroriy arizalar, taklifni rad etish va maxfiylik murojaatlarini o‘z muddatida yopish ulushini solishtirish mumkin. Bir xil hafta kunlari va qurilma turlarini taqqoslang. Mavjud ruxsatga mos umumlashtirilgan hisoblarni ishlating. Kichik guruhlarni hisobotda birlashtiring. Telefon, email, qidiruv matni, rezyume, aniq GPS va sessiya yozuvini tahlilga kiritmang. Ushbu o‘zgarishning konversiyaga ta’siri hali o‘lchanmagan.

## Sinov va chiqarish

- `pnpm audit --prod` dastlab 6 kritik, 28 yuqori, 31 o‘rta va 7 past darajali ogohlantirish qaytardi. Next.js 16.5.3, Sentry 10.78.2, Vite va Vitest yangilandi, foydalanilmayotgan PostHog SDK olib tashlandi. Sentry yig‘uvchisidagi glob va TypeScript ESLint ichidagi minimatch yangilanishi yo‘naltirilgan. Asosiy paketlar tuzatilgan versiyalarni qabul qilganda bu ikki vaqtinchalik bog‘liqlik qoidasini olib tashlashni tekshiring. Biriktirilgan lockfile bilan `pnpm audit` hamda `pnpm audit --prod` tekshiruvida 0 ta ma’lum ogohlantirish chiqdi. Bu natija kod, server yoki kelajakdagi kutubxonalar xavfsizligiga kafolat bermaydi.
- PostgreSQL 17 da [0132](../supabase/migrations/0132_account_lifecycle.sql) va [0133](../supabase/migrations/0133_profile_visibility.sql) ham qo‘llanib, 34 ta SQL test to‘plami tekshirildi. Fayllarni tozalashning 238 ta obyektli sinovi soxta Storage bilan bajarildi. Haqiqiy saqlash servisi, o‘chirish va tiklash jarayoni oldin alohida sinov hisobida tekshirilsin.
- Chromium bilan ikkita lokal production build, 34 ta sun’iy e’lon va Buxoro tanlovi ishlatildi. 390 px da kirgan hisob va 1280 px da mehmon tekshirildi. `/uz/jobs` ro‘yxatidagi 20 kartada bir-birining ichiga kirgan havola va tugmalar soni 80 dan 0 ga tushdi. Tafsilot sahifalariga avtomatik so‘rovlar 19 tadan 0 taga tushdi. Natija sinov tarmog‘iga tegishli. Tezlikni production’da p75 LCP, INP va CLS, xatolar va ariza yakunlanishi orqali qayta o‘lchang.
- Sayt `nosniff`, bir manbali freym va referer cheklovlari hamda boshlang‘ich CSP ishlatadi. Bu barcha skriptlar uchun to‘liq ruxsat ro‘yxati emas. Proksidagi TLS, cookie va loglar, administrator MFA, eng kam vakolat, zaxira kalitlari va rotatsiya dalillari alohida tekshirilsin.

### Vakansiyalar ro‘yxati uchun mahalliy o‘lchov

| /uz/jobs | Yakunlangan so‘rovlar | Yuklangan baytlar | Siqilmagan HTML, bayt |
|---|---|---|---|
| Mobil brauzer, 390 px, kirgan hisob | 67 → 26 | 673 049 → 390 649 (−42%) | 294 778 → 305 122 (+3,5%) |
| Kompyuter, 1280 px, mehmon | 59 → 35 | 614 888 → 473 081 (−23%) | 294 538 → 304 656 (+3,4%) |

Har bir holat bir marta o‘lchandi. Har ikki qurilmada yangi Chromium konteksti, faqat lokal so‘rovlar, tahlil o‘chiq, tarmoq tinchigandan keyin 300 ms kutilgan. Yuklangan baytlar CDP orqali yakunlangan javoblar hajmi bo‘yicha, HTML esa siqish ochilgandan keyin o‘lchandi. Siqilmagan asosiy sahifa kattalashdi. Trafikning kamayishi sahifa shuncha foiz tezroq ochilishini anglatmaydi. Tafsilotlar endi bosilgandan keyin yuklangani uchun birinchi ochilish vaqtini ham kuzating.

### Chiqarish ketma-ketligi

1. Sinov muhiti va alohida tiklash sinovidan o‘tgan zaxirani tayyorlang. [Dokploy qo‘llanmasi](self-hosting.md) bo‘yicha `migrate` ishini tekshiring. `0132`, so‘ng `0133` qo‘llanib, keyin yangilangan Edge funksiyalari xizmatga kirishi kerak. Yangi hisob o‘chirish funksiyasi yangi SQL bilan birga ishlaydi.
2. `pg_cron`da `prune-account-deletion-log`ni tekshiring. Agar jadval yaratilmagan bo‘lsa, ishonchli xizmat rolida har soat `select public.prune_account_deletion_log();` buyrug‘ini rejalashtiring. 30 kunlik texnik muddat faqat o‘chirish jurnaliga tanlandi. Muddatning asosini operator tasdiqlashi kerak. Yangi qaydda hisob IDsi, vaqt va hodisa turi bor. Avvalgi jurnallar ham tozalanadi.
3. Vebni, keyin mobil ilovani yangilang. Brauzer xato hisobotiga `NEXT_PUBLIC_SENTRY_DSN`, serverga mustaqil `SENTRY_DSN` kerak. Ishga tushirilmagan integratsiyani bo‘sh qoldiring. Kirish, huquqlar sahifasi, rozilikni qaytarish, rezyume, ariza va o‘chirishni uch tilda tekshiring.
4. [Do‘konlar uchun ro‘yxat](store/data-safety.md) bo‘yicha haqiqiy iOS va Android qurilmalarida push, GPS, fayl, tarmoqsiz chiqish, SDK va trafikni tekshiring. Eski aniq uy nuqtasi yoki lokal rol tiklanmasa foydalanuvchi tanlovni takrorlashi mumkin.
5. Ruxsat yoki ma’lumot ajratilishi buzilsa tegishli funksiyani vaqtincha yoping. Xatoni yangi migratsiya bilan tuzating. Avvalgi keng ruxsatlarga avtomatik qaytmang. O‘chirilgan ma’lumotlarni umumiy tiklash bilan qayta ochmang.
