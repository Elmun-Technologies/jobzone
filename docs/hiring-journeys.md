# Yolla · Qidiruvdan suhbatgacha

## Chiqarish

Avval ma’lumotlar bazasining tiklanadigan zaxirasini tekshiring. 0134 dan keyin 0135–0139 migratsiyalarini tartib bilan qo‘llang va PostgREST sxemasi yangilanganini tekshiring. So‘ng vebni va Flutter qidiruvini yangilang. Eski versiyalar yangi filtrlarni ko‘rsatmasligi mumkin. Shaxsiy kabinetning yangi sahifalari vebda, jumladan mobil brauzerda ishlaydi.

## Nashr va qidiruv

- **0135** xavf belgisi topilgan yangi yoki o‘zgartirilgan vakansiyani qoralamada qoldiradi. Menejer administrator hisobi bilan `/uz/admin/reports` sahifasida matnni ochadi. Kompaniya egasi o‘z e’lonini tasdiqlay olmaydi. Tahrirdan keyin avvalgi tasdiq so‘rovi eskiradi. Rad etilgan e’lon ish beruvchi kabinetida tuzatish uchun qoladi. Qoidalar barcha firibgarlikni aniqlashga kafolat bermaydi. Avvaldan ochiq e’lonlar ommaviy qayta tekshirilmaydi.
- **0136** lavozimdagi 36 guruh so‘zlarni uch tilda moslaydi. Qidiruv mezonlari egasining `saved_searches` yozuvida saqlanadi. Masofa uchun nuqta 0,005 darajali to‘rga yaxlitlanadi. Tartiblash va ko‘rinish xabarlarga ta’sir qilmaydi. Eski qidiruvlarda yo‘q filtrlar tiklanmaydi.

## Nomzod va ish beruvchi

- **0137** ish beruvchi kafolatni belgilaganda minimal va maksimal summalar farqini eng yuqori bonus sifatida ko‘rsatadi. Bozor ko‘rsatkichi shu hudud, toifa, valyuta, davr va soliq turidagi boshqa kamida beshta ochiq vakansiyaning eng past takliflari medianasi. Bu amalda to‘langan maoshlar statistikasi emas.
- Kompaniyaning oxirgi 90 kunda kelgan arizalarida birinchi mazmunli holat o‘zgarishigacha o‘tgan vaqt o‘rtachasi kamida beshta javobdan so‘ng chiqadi. Ochib ko‘rish, qaytarib olish va tashqi yozishmalar hisobga kirmaydi. 48 soat javobsiz qolgan arizalar `/uz/employer` sahifasining yuqorisida turadi.
- Ish beruvchi Toshkent vaqti bilan 90 kun ichidagi bir yoki ikki vaqtni yuboradi. Nomzod `/uz/account/applications` sahifasida vaqt tanlaydi yoki boshqasini so‘raydi. Bir vaqtda ikki suhbatni tasdiqlashga yo‘l qo‘yilmaydi.
- Ko‘nikmalar nomzod profilidagi yozuvlar bilan solishtiriladi. Ro‘yxatda yo‘q ko‘nikma nomzodga yetishmaydi degan xulosa chiqarilmaydi. Natija faqat shu hisobga ko‘rinadi.
- **0138** orqali `/uz/account/learning` sahifasida Excel, xavfsiz ish qidirish va mijoz bilan muloqot darslari ochiladi. Shaxsiy sertifikat dars yakunlanganini qayd etadi. Kasbiy malaka berilmaydi.
- Tariflar yoqilganida `/uz/tariflar` sahifasida saqlangan qidiruvlar yoki ish beruvchining kontakt, taklif va brendli e’lon limitlari 80 foizga yetganda tavsiya chiqishi mumkin. Bir xil muddat va auditoriyada zarur limitlarning barchasini oshiradigan eng arzon yuqori tarif tanlanadi. Avtomatik xarid yo‘q.
- **0139** orqali [Yolla Smena](daily-jobs.md) alohida `/uz/jobs/shifts` sahifasida ishlaydi. Kunlik stavkadan smena sanasi taxmin qilinmaydi.

## Qabul sinovi

`bash supabase/tests/db/run.sh` bilan qoidalarni tekshiring. Ajratilgan test muhitida `bash supabase/tests/e2e/run.sh` orqali ikki foydalanuvchi nomidan e’lon, ariza va suhbat ssenariysini bajaring. Production build bilan vakansiyaning bevosita havolasini mehmon va nomzod sifatida oching. Shaxsiy moslik ommaviy sahifaning keshlangan HTML nusxasiga tushmasligi kerak.
