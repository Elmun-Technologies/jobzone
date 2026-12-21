# Yolla tariflarida chegirma e’lon qilish

**Boshlang‘ich holat.** `0129` migratsiyasi hech qanday aksiyani yoqmaydi. Barcha mavjud va yangi promokodlar dastlab yashirin. Obunalar o‘chiq bo‘lsa, tariflar tanishish uchun ko‘rsatiladi. Sotuv, sinov va ommaviy takliflar ishlamaydi.

Obunalar yoqilganda boshlang‘ich katalogda faqat ish izlovchining **Start** tarifida 7 kunlik bepul sinov bor. U ilgari birorta obuna davri bo‘lmagan hisobga bir marta beriladi. Oldingi bepul sinov yoki administrator bergan obuna ham hisobga olinadi. Sinov avtomatik pullik obunaga aylanmaydi.

## Menejer uchun

1. **Obunalar → Promokodlar** bo‘limini oching (`/uz/admin/subscriptions#promokodlar`). Har bir aksiya uchun alohida kod tanlang. Mavjud kodni qayta saqlash uning shartlarini yangilaydi.
2. Chegirmani 1–99% oralig‘ida belgilang. **Kim uchun** va **Tarif** bir-biriga mos kelsin. «Hamma» va «Har qanday pullik tarif» tanlansa, kod ikki auditoriyaning barcha faol pullik tariflariga qo‘llanadi.
3. Foydalanish limitini va tugash sanasini kiriting. Bo‘sh limit cheksiz. Sana Toshkent vaqti bilan tanlangan kunning oxirini bildiradi (23:59:59). **Saqlash** tugmasini bosing.
4. Shartlarni tekshiring. Faol va tugash vaqti kelmagan kod yonidagi **E’lon qilish** tugmasini bosib tasdiqlang. Muddatsiz kodni ommaga chiqarib bo‘lmaydi. Ommaviy kodni istalgan mehmon o‘qiy oladi.
5. **Yashirish** kodni tariflar sahifasidan oladi. Kodni bilgan odam uni hali ham kiritishi mumkin. Yangi xaridlarda ishlatishni ham to‘xtatish uchun **O‘chirish**ni tanlang. Faollashtirgandan yoki chegirma shartlarini o‘zgartirgandan so‘ng kodni qayta e’lon qiling. Faqat ichki izohni tahrirlash bunga ta’sir qilmaydi.

**Qaysi narx ko‘rinadi?** Har bir tarif uchun foydalanuvchiga mos eng katta chegirma tanlanadi. Foizlar teng bo‘lsa, avval muddati tezroq tugaydigan kod, so‘ng alifbo bo‘yicha birinchi kod chiqadi. Bir hisob bir kodni bir marta ishlatadi. Limit to‘lov o‘tganda hisoblanadi. Kirgandan so‘ng mos taklif o‘zgarishi mumkin. Chegirmalar qo‘shilmaydi. Yakuniy summani server buyurtma yaratishda hisoblaydi.

## Narxni qanday tushuntirish kerak?

Quyidagi misollar boshlang‘ich katalogga asoslangan. E’lon berishdan oldin amaldagi narx va imkoniyatlarni tekshiring.

| Tarif o‘zgarishi | Xaridorga nima qo‘shiladi? |
|---|---|
| Ish izlovchi Start → Plus, 25 000 → 50 000 so‘m | Ariza va rezyumega ustuvorlik, rezyumeni kim ko‘rganini bilish. |
| Ish beruvchi Start → Business, 100 000 → 200 000 so‘m | Oyiga yangi nomzodlar bilan aloqa limiti 20 tadan 100 taga, takliflar 10 tadan 50 taga oshadi. Ikkala limit ham 5 baravar ko‘payadi. |

Masalan, Start va Plus orasidagi farq 25 000 so‘m. Plus uchun chegirmasiz 50 000 so‘m to‘lanadi. Start tarifining qolgan kunlari narxdan chegirilmaydi. Yuqori tarif darhol boshlanadi, avvalgi davr ham davom etadi. Shu tarifni uzaytirish muddatni qo‘shadi. Pastroq pullik tarif yuqori tarif muddati tugagach boshlanadi.

Aksiya sanasi kodning amal qilish muddatini bildiradi. Obuna muddati alohida belgilanadi, odatda 30 kun. Oylik limitlar Toshkent taqvimi bo‘yicha yangilanadi. Saqlangan qidiruvlar limiti bir vaqtda nechta qidiruvni saqlash mumkinligini bildiradi.

## Sinov uchun ikki g‘oya

Bu takliflar **yaratilmagan va faol emas**. Ish izlovchi Plus uchun 20% chegirmada 50 000 so‘m o‘rniga 40 000 so‘m, ish beruvchi Business uchun 10% chegirmada 200 000 so‘m o‘rniga 180 000 so‘m chiqadi. Avval bitta tarifni sinang. Amaldagi narx, real tugash sanasi va tasdiqlangan limitni ko‘rsating.

Bir xil davomiylikdagi aksiyasiz va aksiyali davrlarni har bir tarif bo‘yicha alohida solishtiring. «Ishlatildi» ustunida kod ishlatilishini tekshiring. To‘langan buyurtmalar soni va `amount_uzs` yig‘indisini `subscription_orders` jadvalidan `status = 'paid'` bo‘yicha oling. Sahifaga kirganlar soni o‘lchansa, xarid qilganlar ulushini ham hisoblang. Sinovlar va to‘lovni kutayotgan buyurtmalarni tushumga qo‘shmang.

## Joriy qilish va tekshirish

- [Ishga tushirish ro‘yxati](go-live-checklist.md) bo‘yicha avval `0129_public_plan_offers.sql` migratsiyasini, so‘ng veb va mobil versiyalarni chiqaring. `public_plan_offers()` natijasini foydalanuvchilar orasida umumiy keshlamang.
- Sinov muhitida mehmon, yangi hisob va avval kod ishlatgan hisob bilan ikkala auditoriyani tekshiring. Yashirin, muddati tugagan, limiti to‘lgan va boshqa tarifga tegishli kod ko‘rinmasin.
- Tarifdagi chegirmali summani to‘lov sahifasi va sinov buyurtmasi bilan solishtiring. Kodni olib tashlash, muddat tugashi, yashirish va o‘chirishni tekshiring. Administrator jurnalida `subscription.promo_public` yozuvini tasdiqlang.
