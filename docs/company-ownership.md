# Yolla’da import qilingan kompaniyani egasiga biriktirish

**«Bu kompaniya siznikimi?»** bo‘limida kompaniya vakili mavjud profilni boshqarish uchun so‘rov yuboradi. Vakil shu kompaniya nomidan vakansiya joylash huquqini faqat Yolla menejeri uning vakolatini shaxsan tekshirib, so‘rovni tasdiqlaganidan keyin oladi.

Bu jarayon Yolla’dagi profilni boshqarish huquqini beradi. Yuridik egalik va kompaniyaning «Tasdiqlangan» belgisi alohida masalalar.

![Kompaniya profilini vakilga biriktirish sxemasi](company-ownership.svg)

## Vakil qanday yo‘l tutadi?

1. Kompaniya sahifasida **«Bu kompaniya siznikimi?»** bo‘limidagi **«Boshqarish huquqini so‘rash»** tugmasini tanlang yoki kompaniya yaratish sahifasida (`/uz/employer/onboarding`) mavjud profilni qidiring. So‘rov yuborish uchun hisobingizga kiring.
2. Nomi, shahri, sayti va e’lonlariga qarab aynan o‘z kompaniyangizni tanlang. Nomlar o‘xshash bo‘lsa, boshqa tashkilot profiliga so‘rov yubormang.
3. Lavozimingizni, ish bo‘yicha aloqa manzilingizni va vakolatingizni qanday tekshirish mumkinligini yozing. Masalan, «Kadrlar bo‘limi boshlig‘iman. Kompaniya saytining “Aloqa” bo‘limidagi markaziy raqam orqali kadrlar bo‘limiga ulanib, vakolatimni tasdiqlashingiz mumkin».
4. Menejer tekshiruvini kuting. So‘rov kutilayotgan paytda uni bekor qilish mumkin. Rad etilsa, sababini o‘qing, ma’lumotni aniqlashtiring va kompaniya hali bo‘sh bo‘lsa, qaytadan murojaat qiling.
5. Tasdiqlangach ish beruvchi kabinetini oching, kompaniya ma’lumotlarini tekshiring va yangi vakansiya yarating.

**Maxfiylik.** Pasport nusxasi, shaxsiy identifikatsiya raqami, bank rekvizitlari, parol yoki bir martalik kod yubormang. Dalil uchun ochiq korporativ manba yoki tashkilotning ommaviy reyestrdagi raqamini ko‘rsatish kifoya. Dalilni menejer alohida tekshiradi.

<details>
<summary>Jarayonning batafsil sxemasi</summary>

```mermaid
flowchart TD
    A["Import qilingan e’lon"] --> B{"Ish beruvchining nomi aniq berilganmi?"}
    B -- "Yo‘q" --> C["Manba nomi bilan ko‘rsatiladi. So‘rov qabul qilinmaydi"]
    B -- "Ha" --> D{"Profilni boshqaruvchi bormi?"}
    D -- "Ha" --> E["Mavjud profil qoladi. Takroriy import o‘tkazib yuboriladi"]
    D -- "Yo‘q" --> F["Bu kompaniya siznikimi?"]
    F --> G["Vakil tizimga kiradi va so‘rov yuboradi"]
    G --> H["Kutilmoqda. Vakilga hali huquq berilmagan"]
    H -- "Vakil bekor qildi" --> I["Bekor qilindi"]
    H --> J["Menejer mustaqil topilgan rasmiy aloqa kanali orqali tekshiradi"]
    J --> K{"Aynan shu vakilning vakolati tasdiqlandimi?"}
    K -- "Nizo yoki noaniqlik bor" --> L["Qarorni kutish. Mas’ul menejerga topshirish"]
    L --> J
    K -- "Yo‘q" --> M["Sababini yozib rad etish"]
    K -- "Ha" --> N["Menejer tasdiqlaydi. Mavjud profil vakil hisobiga biriktiriladi"]
    N --> O["Vakil odatdagi qoidalar bo‘yicha vakansiya joylaydi"]
    N --> P["Shu kompaniya bo‘yicha boshqa ochiq so‘rovlar yopiladi"]
```

</details>

**Misol.** «Toshkentda ish» kanalida «Sahro Logistics haydovchi izlaydi» deb yozilgan bo‘lsa, so‘rov «Sahro Logistics» profiliga tegishli. Faqat «Haydovchi kerak» deb yozilgan bo‘lsa, kanal nomi ish beruvchi o‘rnida ko‘rsatilishi mumkin. Bunday yozuvni biror vakilga biriktirib bo‘lmaydi.

## Menejer uchun tekshiruv tartibi

**1. Navbatni oching.** Administrator sifatida **Kompaniya egaligi** (`/admin/company-claims`) bo‘limiga kiring. O‘zbekcha manzil `/uz/admin/company-claims`. Kutilayotgan so‘rovlar avval eng eskisidan ko‘rsatiladi. O‘zingiz yuborgan so‘rovni boshqa vakolatli menejer ko‘rib chiqishi kerak.

**2. Tashkilotni aniqlang.** «Kompaniya va vakansiyalar» havolasini oching. Kompaniya sahifasi, import qilingan e’lonlar, shahar, rasmiy sayt va ochiq reyestrdagi ma’lumotlarni solishtiring. Nomdosh kompaniyalar, filiallar, vositachilar va bir nechta ish beruvchi e’lon beradigan kanallarni ajrating.

**3. Mustaqil aloqa qiling.** Kompaniyaning rasmiy sayti yoki ishonchli reyestridan telefon raqami yoki korporativ elektron pochta manzilini o‘zingiz toping. Faqat so‘rovdagi raqamga qo‘ng‘iroq qilish yoki dalil sifatida berilgan havolani ochish yetarli emas. Tashkilot vakili bilan bevosita bog‘lanib quyidagilarni aniqlang.

- Murojaat qilgan shaxs shu kompaniyada ko‘rsatilgan lavozimda ishlaydimi?
- U Yolla profilini boshqarishga, kompaniya nomidan e’lon berishga va nomzodlar ma’lumotlari bilan ishlashga vakolatlimi?
- So‘rovda berilgan ish manzili yoki raqami aynan shu vakilga tegishlimi?

**4. Nizoni hal qiling.** Bir nechta vakil murojaat qilsa, birinchi kelgan so‘rovga avtomatik ustunlik bermang. Tashkilotning vakolatli rahbari bilan qaysi hisobga boshqaruv berilishini aniqlang. Javoblar zid bo‘lsa, so‘rovlarni kutilayotgan holatda qoldiring va mas’ul menejerga topshiring. Boshqa murojaatchilarning ismi, dalili yoki aloqa ma’lumotini oshkor qilmang. Profil allaqachon biriktirilgan bo‘lsa, amaldagi boshqaruvchini almashtirish masalasini alohida ko‘rib chiqing. Ushbu so‘rov mavjud egani almashtirmaydi.

**5. Qarorni izohlang.** Tasdiqlash va rad etishda 5–1000 belgidan iborat izoh yoziladi.

| Qaror | Izohni kim ko‘radi? | Namuna |
|---|---|---|
| Tasdiqlash | Vakolatli administratorlar | «12-may kuni rasmiy saytdagi markaziy telefon orqali kadrlar direktori vakilning profilni boshqarish vakolatini tasdiqladi.» |
| Rad etish | Murojaatchi ham o‘qiydi | «Ish beruvchining rasmiy aloqa kanali orqali vakolatingizni tasdiqlay olmadik. Kompaniya domenidagi ish manzilingizni ko‘rsatib, qayta yuboring.» |

**6. Qarorni saqlang.** «Egalikni tasdiqlash» tugmasini tanlasangiz, rasmiy kanal orqali vakolatni tekshirganingizni belgilang, asosni yozing va «Egalikni o‘tkazish» tugmasini bosing. Rad etishda «Rad etish»ni tanlang, sababini yozing va «Sababni yuborish»ni bosing. So‘rov allaqachon yopilgan bo‘lsa, sahifani yangilab, yakuniy holatni tekshiring.

Izohda aloqa turi, sana va tekshiruv natijasi kifoya. Shaxsiy yozishmalarni ko‘chirmang. Menejerning amaliy tekshiruvi inson zimmasida. Tizim administrator qarorini qayd qiladi, telefon suhbati yoki korporativ javob haqiqatda bo‘lganini o‘zi aniqlay olmaydi.

## Huquqlar va ma’lumotlar

- **Manba nomlari.** Eski importda manba va kompaniya nomi bir xil bo‘lgan yozuvlar ehtiyot chorasi sifatida so‘rovlar uchun yopiladi. Yangi importda manba va nomi aniq ko‘rsatilgan ish beruvchi alohida saqlanadi.
- **Qidiruv.** Yozilishi bir xil yoki o‘xshash nomlar ko‘rsatiladi. Import nomi bilan aniq moslik yangi nusxa yaratishni to‘xtatadi. Qisman o‘xshash nomning o‘zi to‘siq bo‘lmaydi. Boshqaruvchisi bor profilga qayta so‘rov yuborilmaydi. Nomlari faqat yozilishi yoki «MChJ», «LLC» kabi qo‘shimchalari bilan farq qiladigan profillar bitta nom deb ko‘riladi. Bunday nomdoshlar turli tashkilotlar bo‘lsa, menejer ularni alohida aniqlashtirishi kerak.
- **Chegaralar.** Bir foydalanuvchida bir vaqtning o‘zida bitta ochiq so‘rov bo‘ladi. Bitta kompaniyaga bir nechta vakil murojaat qilishi mumkin. Boshqa kompaniyani boshqarayotgan hisobga ikkinchisi biriktirilmaydi. Lavozim 2–100, ish uchun aloqa 5–160, dalil 10–1500 belgidan iborat.
- **Ko‘rinish.** Mehmon kompaniyaga so‘rov berish mumkinligini biladi. Vakilga faqat o‘z so‘rovlari va rad etilgan bo‘lsa, sababi qaytariladi. `my_company_claims()` eng so‘nggi 20 ta so‘rovni qaytaradi. Veb sahifa kutilayotgan yoki eng so‘nggi so‘rovni ko‘rsatadi. Menejerga mo‘ljallangan navbatda bir sahifada 50 ta so‘rov ko‘rsatiladi. Aloqa va dalil ommaviy kompaniya profiliga chiqmaydi.
- **Tasdiq.** Kompaniya identifikatori va sahifa manzili saqlanadi. Mavjud profilning `owner_id` maydoniga murojaatchining hisob identifikatori yoziladi va uning roli `employer` bo‘ladi. Shu kompaniya bo‘yicha boshqa ochiq so‘rovlar `superseded` holatiga o‘tadi. Yuridik tekshiruv belgisi o‘zgarmaydi.
- **E’lonlar.** Avval import qilingan vakansiyalarning manba nomi, havolasi va manbadagi aloqa ma’lumoti saqlanadi. Keyingi avtomatik import shu biriktirilgan kompaniyaga mos kelsa, yangi nusxa yaratilmaydi. Vakilning o‘zi yaratgan vakansiyalarga platformaning amaldagi moderatsiya, to‘lov, muddat va tarif qoidalari qo‘llanadi. Tasdiq tarif yoki to‘lov imtiyozi bermaydi.

| Holat | Vakil uchun ma’nosi |
|---|---|
| `pending` | Menejer tekshiruvini kutmoqda. Bekor qilish mumkin. |
| `approved` | Mavjud kompaniya profiliga boshqaruv huquqi berildi. |
| `rejected` | So‘rov rad etildi. Sababini ko‘rib, ma’lumotni to‘g‘rilash mumkin. |
| `cancelled` | Vakil ko‘rib chiqilmagan so‘rovini bekor qildi. |
| `superseded` | Kompaniya boshqa vakilga biriktirilgani uchun so‘rov yopildi. |

## Joriy qilish va qabul sinovi

1. [Ishga tushirish ro‘yxati](go-live-checklist.md) bo‘yicha zaxira nusxasini tekshiring. Sinov muhitida avval `0128_company_claims.sql` migratsiyasini qo‘llang, keyin unga mos veb va mobil versiyalarni chiqaring. Dokploy uchun [server yo‘riqnomasi](self-hosting.md)ga qarang.
2. Loyiha ildizida quyidagi mahalliy sinovlarni ishga tushiring. SQL testlari vaqtinchalik PostgreSQL bazasidan, yakuniy sinov esa Docker Compose orqali alohida autentifikatsiya va ma’lumotlar xizmatlaridan foydalanadi.

```bash
bash scripts/check-migrations.sh
env -u DATABASE_URL bash supabase/tests/db/run.sh
bash supabase/tests/e2e/run.sh
```

3. Sinov muhitida ikkita vakil, ikkita alohida administrator va sun’iy kompaniya bilan quyidagi holatlarni tekshiring. Har bir natijani veb va mobil versiya raqami bilan qayd eting.

| Sinov | Kutilgan natija |
|---|---|
| Importda kompaniya nomi berilgan va faqat kanal nomi bor ikki xil e’lon | So‘rov tugmasi faqat nomi aniq ko‘rsatilgan, bo‘sh kompaniyada chiqadi. |
| Birinchi vakil so‘rov yuboradi | Menejer uni ko‘radi. Vakil hali shu kompaniya nomidan vakansiya joylay olmaydi. |
| Begona foydalanuvchi, ikkinchi vakil va mehmon | Birinchi vakilning dalili, kontakti va izohlarini ko‘rmaydi. |
| Vakil bekor qiladi yoki menejer rad etadi | Boshqaruv berilmaydi. Rad sababini faqat tegishli vakil va administrator ko‘radi. |
| Ikki vakilning so‘rovini ikki menejer bir vaqtda tasdiqlaydi | Bitta so‘rov qabul qilinadi. Ikkinchisi yopiladi. Sahifani yangilaganda yakuniy holatlar ko‘rinadi. |
| Tasdiqlangan vakil yangi e’lon joylaydi | E’lon o‘sha kompaniyaga bog‘lanadi. Eski e’lon manbasi va kompaniyaning tekshiruv belgisi saqlanadi. |
| O‘sha kompaniya nomi bilan yana import keladi | Boshqa bo‘sh profil yoki yangi avtomatik vakansiya yaratilmaydi. |
