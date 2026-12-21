# Xarita, tavsiyalar va bildirishnomalarni chiqarish

## Bazani tayyorlash

1. Avval zaxirani alohida muhitda tiklang. Amaldagi hajmga yaqin nusxada migratsiya vaqti, bo‘sh disk va yozuv bloklanishini o‘lchang. Mijozlarning oldingi versiyasini tayyor tuting.
2. 0144 dan keyin 0145–0148 ni tartibda qo‘llang. 0145 mavjud e’lonlardan qidiruv jadvalini to‘ldiradi va indekslarni yaratadi. Katta bazada buning uchun kam yuklama vaqtini tanlang. Ish nomi, joylashuv, holat, kompaniya yoki soha nomidagi o‘zgarishlarni triggerlar kuzatadi. Kasblar lug‘ati yoki joylar ma’lumotnomasi yangilansa, alohida migratsiyada indekslangan matn va nuqtalarni qayta hisoblang.
3. PostgREST sxemasini yangilang. Eski mijozdan ishni ko‘rish va ariza topshirishni tekshiring, so‘ng veb va Flutter versiyalarini yangilang. Xatoda avval mijozni oldingi versiyaga qaytaring. Bazani tiklashdan oldin zaxiradan keyingi ariza va xabarlarni saqlab qolish rejasini tekshiring.

## Mahalliy takrorlash

PostgreSQL va loyiha talab qiladigan kengaytmalar o‘rnatilgan muhitda repo ildizidan bajaring.

```sh
env -u DATABASE_URL -u KEEP RESTORE_DRILL=1 DISCOVERY_SCALE=1 bash supabase/tests/db/run.sh
```

Sinov vaqtinchalik klaster va sun’iy ma’lumotlar bilan ishlaydi. 10 mingta e’lonli zaxira tiklanadi. 100 ming e’lon asosiy jadvallardan qidiriladi. Bir million qatorlik tekshiruv faqat alohida indekslangan jadvalga tegishli. Tarmoq, parallel foydalanuvchilar va haqiqiy tiklash muddati alohida o‘lchanadi.

## Qabul sinovlari

- Toshkent va Buxoroda GPS yoqilgan hamda rad etilgan holatda sinang. Xaritani surib, yangi hududda qidiring, keyin chegarani olib tashlang. Kunlik haq va oylik ishlar ajralib tursin. Nuqtasi noma’lum ish oddiy ro‘yxatda qolishi mumkin.
- Ish izlovchi yashirgan vakansiya bo‘yicha taklif yuborilmasin. Bir ishga mos ikkita saqlangan qidiruv bitta xabar bersin. Avval ariza topshirilgan ishga yangi xabar kelmasin. Yangi ish bilan Pro va bepul tarif muddatlarini tekshiring.
- Administrator hisobotida eski profillar, voyaga yetmaganlar, tug‘ilgan sanasi noma’lum profillar va ko‘rinish tanlovi qayd etilmagan hisoblarni tekshiring. Hisoblagichning o‘zi rozilikni isbotlamaydi. Ma’lumotlar joylashuvi, saqlash muddati va huquqiy asosni mas’ul mutaxassis bilan tasdiqlang.
- Android va iOS qurilmalarida GPS, bildirishnoma, tebranish, fon rejimidan qaytish hamda hisob almashishni sinang. Tajriba bayrog‘ini yoqishdan oldin analitika rad etilganda hodisa yuborilmasligini tekshiring.
