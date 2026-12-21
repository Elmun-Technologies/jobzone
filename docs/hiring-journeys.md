# Yolla · Qidiruvdan suhbatgacha

## Chiqarish

Avval ma’lumotlar bazasining tiklanadigan zaxirasini tekshiring. 0134 dan keyin 0135–0148 migratsiyalarini tartib bilan qo‘llang va PostgREST sxemasi yangilanganini tekshiring. So‘ng vebni va Flutter ilovasini yangilang. Eski versiyalar yangi filtrlarni ko‘rsatmasligi mumkin. Shaxsiy kabinetning yangi sahifalari vebda, jumladan mobil brauzerda ishlaydi.

## Nashr va qidiruv

- **0135** xavf belgisi topilgan yangi yoki o‘zgartirilgan vakansiyani qoralamada qoldiradi. Menejer administrator hisobi bilan `/uz/admin/reports` sahifasida matnni ochadi. Kompaniya egasi o‘z e’lonini tasdiqlay olmaydi. Tahrirdan keyin avvalgi tasdiq so‘rovi eskiradi. Rad etilgan e’lon ish beruvchi kabinetida tuzatish uchun qoladi. Qoidalar barcha firibgarlikni aniqlashga kafolat bermaydi. Avvaldan ochiq e’lonlar alohida navbatda ko‘rib chiqiladi.
- **0136** lavozimdagi 36 guruh so‘zlarni uch tilda moslaydi. Qidiruv mezonlari egasining `saved_searches` yozuvida saqlanadi. Masofa uchun nuqta 0,005 darajali to‘rga yaxlitlanadi. Tartiblash va ko‘rinish xabarlarga ta’sir qilmaydi. Eski qidiruvlarda yo‘q filtrlar tiklanmaydi.

## Nomzod va ish beruvchi

- **0137** ish beruvchi kafolatni belgilaganda minimal va maksimal summalar farqini eng yuqori bonus sifatida ko‘rsatadi. Bozor ko‘rsatkichi shu hudud, toifa, valyuta, davr va soliq turidagi boshqa kamida beshta ochiq vakansiyaning eng past takliflari medianasi. Bu amalda to‘langan maoshlar statistikasi emas.
- Kompaniyaning oxirgi 90 kunda kelgan arizalarida birinchi mazmunli holat o‘zgarishigacha o‘tgan vaqt o‘rtachasi kamida beshta javobdan so‘ng chiqadi. Ochib ko‘rish, qaytarib olish va tashqi yozishmalar hisobga kirmaydi. 48 soat javobsiz qolgan arizalar `/uz/employer` sahifasining yuqorisida turadi.
- Ish beruvchi Toshkent vaqti bilan 90 kun ichidagi bir yoki ikki vaqtni yuboradi. Nomzod `/uz/account/applications` sahifasida vaqt tanlaydi yoki boshqasini so‘raydi. Bir vaqtda ikki suhbatni tasdiqlashga yo‘l qo‘yilmaydi.
- Ko‘nikmalar nomzod profilidagi yozuvlar bilan solishtiriladi. Ro‘yxatda yo‘q ko‘nikma nomzodga yetishmaydi degan xulosa chiqarilmaydi. Natija faqat shu hisobga ko‘rinadi.
- **0138** orqali `/uz/account/learning` sahifasida Excel, xavfsiz ish qidirish va mijoz bilan muloqot darslari ochiladi. Shaxsiy sertifikat dars yakunlanganini qayd etadi. Kasbiy malaka berilmaydi.
- Tariflar yoqilganida `/uz/tariflar` sahifasida saqlangan qidiruvlar yoki ish beruvchining kontakt, taklif va brendli e’lon limitlari 80 foizga yetganda tavsiya chiqishi mumkin. Bir xil muddat va auditoriyada zarur limitlarning barchasini oshiradigan eng arzon yuqori tarif tanlanadi. Avtomatik xarid yo‘q.
- **0139** orqali [Yolla Smena](daily-jobs.md) alohida `/uz/jobs/shifts` sahifasida ishlaydi. Kunlik stavkadan smena sanasi taxmin qilinmaydi.

## Mobil ilova va hisob-kitob

Flutter ilovasida nomzod suhbat va smenalarini arizalar bo‘limidan, ish beruvchi o‘z kabinetidan topadi. Kunlik ishlar filtrida Yolla Smena ochiladi. Profil bo‘limida shaxsiy sertifikatlar va 0144 bilan qo‘shilgan ikki dars bor. Birida kafolatlangan smena haqini bonusdan ajratish, ikkinchisida mijoz manzilini himoyalash o‘rgatiladi.

Tomonlar o‘zaro hisob-kitob qiladi. Xodim to‘lovni tasdiqlashi yoki muddat o‘tganidan keyin menejerga e’tiroz yuborishi mumkin. Platforma pul qabul qilmaydi. 90 kun ichida to‘lov muddati kelgan kamida beshta bekor qilinmagan smena bo‘lsa, xodimlar haqni olganini tasdiqlagan smenalar ulushi ko‘rsatiladi. Tasdiqlanmagan smenada haq to‘lanmagan deb xulosa qilib bo‘lmaydi.

## Qidiruv va nazorat

- 0140 da kasb nomlarining tanlangan yozilish variantlari hisobga olinadi. Moslik kasb, tajriba, ko‘nikma va hududga qarab hisoblanadi. Boshqa mezonlar teng bo‘lsa, nomzod kutgan oylikka mos vakansiya oldinga chiqadi. Bir e’lon bir necha saqlangan qidiruvga tushsa, shu tekshiruvda bitta xabar keladi.
- 0141 da bir xil lavozim va aloqa ma’lumotlari bo‘lsa ham turli to‘lov davri, valyuta yoki aniq ajralgan hududdagi e’lonlar alohida qoladi. Bir hududdagi ikkita filialni doimo ajratish kafolatlanmaydi.
- 0142 dan keyin administrator `/uz/admin/reports` sahifasidagi «Ochiq e’lonlarni tekshirish» ro‘yxatini ko‘radi. Sababni asl e’lon bilan solishtiring. To‘liqlik bali shartlar qanchalik batafsil yozilganini bildiradi. U ishonchlilik kafolati bermaydi.
- 30 kunlik hisobotdagi qaytgan nomzodlar shu oraliqda kamida yetti kun farq bilan ariza bergan shaxslardir. Ilovani aynan yettinchi kuni ochish alohida o‘lchanmaydi.

## Tariflarni sinash

0143 da taklif kodi dastlab o‘chiq. Obunalar va `referral_slots.enabled` yoqilsa, telefonini tasdiqlagan ikki ish izlovchi bir marta qo‘shimcha bittadan qidiruv saqlash imkonini oladi. Yangi kodlarni to‘xtatish avvalgi bonuslarni saqlaydi. Cheksiz tarifda limit o‘zgarmaydi.

Ish beruvchi kalkulyatorda tanlangan muddat uchun kutilgan yollash soni va bir xodimdan tejashni kiritadi. Natijadan tarif narxi ayriladi. Hisob foydalanuvchi qurilmasida bajariladi. `NEXT_PUBLIC_YOLLA_ROI_EXPERIMENT=1` bilan yig‘ilgan vebda analitikaga rozilik bergan tashriflar uchun kalkulyator sarlavhasining ikki varianti sinovdan o‘tadi. `roi_impression` va `roi_open` bo‘yicha ochilishlar sonini solishtirish mumkin. Kalkulyator bir marta yuklanganida ko‘rish va birinchi ochish bir martadan sanaladi. Sahifa qayta yuklansa yangi hodisa qayd etilishi mumkin. Narx o‘zgarmaydi.

## Qabul sinovi

`bash supabase/tests/db/run.sh` bilan qoidalarni tekshiring. Ajratilgan test muhitida `bash supabase/tests/e2e/run.sh` orqali ikki foydalanuvchi nomidan e’lon, ariza va suhbat ssenariysini bajaring. Production build bilan vakansiyaning bevosita havolasini mehmon va nomzod sifatida oching. Shaxsiy moslik ommaviy sahifaning keshlangan HTML nusxasiga tushmasligi kerak.

Mahalliy tiklash mashqi uchun `env -u DATABASE_URL RESTORE_DRILL=1 bash supabase/tests/db/run.sh` buyrug‘ini bajaring. U vaqtinchalik PostgreSQL ichida sun’iy yozuvlar yaratadi, zaxirani ikkinchi bazaga tiklaydi, sertifikatga kirish huquqlarini sinaydi va 10 mingta e’londa tavsiya hamda qidiruv vaqtini chiqaradi. Bu sinov serverdagi zaxiralarni yoki haqiqiy trafikdagi kechikishni tekshirmaydi.
