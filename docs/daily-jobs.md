# Kunlik ishlar

## Hozirgi bo‘limlar

Xarita va ro‘yxat bir xil qoida bilan ochiladi. Oddiy vakansiyalar asosiy sahifada qoladi. «Kunlik ishlar» ro‘yxati (`/uz/jobs?pay=daily`) va xaritasi (`/uz/explore?pay=daily`) kun uchun haq belgilangan e’lonlarni ko‘rsatadi. Bu yo‘llar sayt manziliga nisbatan berilgan.

| E’londagi shart | Bo‘lim | Sabab |
| --- | --- | --- |
| Kuniga 180 000 so‘m, hisob-kitob haftada bir marta | Kunlik ishlar | Bir kunlik stavka ma’lum |
| Oyiga 5,5 mln so‘m, pul har kuni beriladi | Vakansiyalar | Stavka oylik |
| Smenaga 200 000 so‘m | Vakansiyalar | Smena uzunligi mustaqil ko‘rsatiladi |
| Bir martalik topshiriq, narxi kelishiladi | Vakansiyalar | Kunlik stavka ko‘rsatilmagan |
| Ish beruvchi yozgan 180 000 so‘m, davri noma’lum | Vakansiyalar | Miqdorning o‘zi davrni bildirmaydi (importda boshqacha, 0163) |

Tizim bo‘limni `salary_period = 'day'` orqali tanlaydi. `payout_frequency` pul berish davriyligini bildiradi. Ikkalasi ham shartnoma muddatini belgilamaydi. Ish beruvchidan uzoq muddatli ish uchun ham kunlik haq taklifi kelishi mumkin.

Kunlik e’lonlar umumiy tavsiyalar, premium to‘plamlar va avtomatik rezyume tarqatishdan chiqarilgan. Aniq kompaniyaga obuna, saqlangan e’lon, avvalgi ariza va to‘g‘ridan-to‘g‘ri havola ishlashda davom etadi. Platforma bo‘yicha jami son ikkala bo‘limni qamraydi.

Saqlangan qidiruv xabarlari foydalanuvchi tanlagan bo‘limga tegishli. Oldingi qidiruvlar umumiy bo‘limda qoladi. Qidiruvni saqlash uchun kalit so‘z, shahar yoki natijani cheklaydigan boshqa filtr kerak.

## Eski importlarni tekshirish

1. [Tekshiruv so‘rovi](../scripts/review-daily-pay.sql)ni mavjud administrator huquqi bilan yopiq SQL oynasida ishga tushiring. U faqat o‘qiydi. Hisobotga asl matn va aloqa ma’lumotlari chiqmaydi.
2. Har bir topilgan e’lonni asl postdagi aynan shu lavozim, summa, valyuta va davr bilan solishtiring. Bitta postda bir nechta ish bo‘lishi mumkin. «Kunlik» so‘zi ish jadvaliga yoki to‘lov vaqtiga ham tegishli bo‘lishi mumkin.
3. Xato aniq bo‘lsa, shu e’lonning haq birligini tuzating. Shubhali holatda ish beruvchidan muddat va stavkani so‘rang. Hisobot barcha xatolarni topa olmaydi. Hech qaysi summa avtomatik ravishda 30 ga ko‘paytirilmaydi.
4. Ro‘yxat, xarita, tavsiya va saqlangan qidiruvda natijani tekshiring. Indekslangan manba matni bo‘lmagan e’lonlarni alohida ko‘rib chiqing.

## Birligi yozilmagan haq · 0163

Import qilingan e’londa «180 000 so‘m» deyilib, birligi yozilmasa, bu kunlik haq hisoblanadi: 80 000–500 000 so‘m oylik maosh bo‘lishi mumkin emas. «120–180» ming so‘mni bildiradi. Bir o‘quvchi, syomka, stajirovka, masofaviy ish yoki boshqa valyutadagi summa bu qoidaga kirmaydi. Bunday va boshqa tushunarsiz summalar maoshi ko‘rsatilmagan e’lon kabi qabul qilinmaydi. Qoida faqat importga tegishli, ish beruvchining o‘zi joylagan e’lon o‘zgarmaydi.

## Telegram kanali va ish kuni · 0164

«Kunlik ishlar» kanali haqi kuniga yoki smenasiga belgilangan barcha ochiq e’lonlarni oladi. Saytdagi bo‘lim esa faqat kunlik haqni ko‘rsatadi. Kanalni ulash: Telegramda kanal oching, botni admin qiling, so‘ng admin panel → Telegram kanallar sahifasida «Kunlik ishlar» ni tanlab tasdiqlang. Butun O‘zbekiston uchun bitta, xohlasangiz har viloyat uchun bittadan kanal ulash mumkin.

Import e’londagi oxirgi ish kunini ham o‘qiydi («ertaga», «Ish kuni: 24-dekabr»). Shu kun tugagach, e’lon sayt, ilova va kanal navbatidan o‘zi chiqadi. Kuni o‘tgan yoki joylari to‘lgan e’lon qabul qilinmaydi. Kanalga chiqib bo‘lgan post o‘chirilmaydi.

## Chiqarish tartibi

Avval [0134 migratsiyasi](../supabase/migrations/0134_daily_pay_discovery.sql), keyin import va Telegram funksiyalari, veb hamda mobil ilova chiqariladi. Migratsiya eski e’lonlar davrini o‘zgartirmaydi. Mobil ilovaning avvalgi versiyalari bo‘limlarni aralashtirib ko‘rsatishi mumkin.

Tekshiruv uchun Toshkent va Buxoroda kunlik va oylik e’lon oching. Har ikki hududda oddiy qidiruv, xarita, keyingi sahifa, saqlangan qidiruv va bildirishnomani tekshiring. Bo‘lim almashganda boshqa davrning maosh chegarasi bekor qilinadi. Bo‘sh natijada boshqa bo‘lim e’lonlari avtomatik qo‘shilmaydi.

## Yolla Smena · 0139

Haqiqiy bir kunlik smenani belgilash uchun ish beruvchi ish sanasi, boshlanish va tugash vaqti, manzil, bo‘sh joy soni, kafolatlangan haq va pul berish vaqtini tasdiqlaydi. Shundagina «Bugun» yoki «Ertaga» tanlovi ishlaydi. Sana Toshkent vaqti bilan hisoblanadi. Agent noaniq matndan bu belgini mustaqil qo‘ymaydi.

Ish izlovchi smenaga ariza beradi. Ish beruvchi joyni tasdiqlagach, ikkala tomon ham uchrashuv tafsilotlarini ko‘radi. Joylar to‘lsa yoki smena boshlansa, qabul yopiladi. Smena boshlanguncha har ikki tomon joyni bekor qila oladi. Ish beruvchi ish tugaganini belgilaydi. Ishchi haq olganini tasdiqlashi yoki to‘lov muddati o‘tgach menejerga murojaat qilishi mumkin. Pulni tomonlar o‘zaro hisob-kitob qiladi.

[Chiqarish tartibi va mezonlar](hiring-journeys.md)
