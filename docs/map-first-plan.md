# Yolla — xarita va masofa birinchi o'rinda (reja)

> Holat: ishchi reja. Server, deploy va to'lov qismlari oxirida, egasi bilan
> birga qilinadi. Bu yerdagi har bir band kodda nimaga tayanishi ko'rsatilgan.

## 1. Muammo

Ko'k yoqali ishchi uyidan 5–10 km uzoqdagi ishga kiradi. Yo'l uzoq va qimmat
bo'ladi, odam kechikadi, bir-ikki oyda ketib qoladi. Ish beruvchi esa yana
odam izlaydi. hh.uz va OLX bu masalani hal qilmaydi: ular ro'yxat beradi,
masofani bermaydi.

**Yollaning ustun tomoni:** har bir vakansiya «uyingizdan qancha uzoq» degan
savolga javob bilan ko'rsatiladi. Kirish nuqtasi esa qidiruv va xaritaning
o'zi.

## 2. Joymee'dan nima olamiz (skrinshotlar bo'yicha)

Joymee — ko'chmas mulk e'lonlari platformasi. Bizga uning shakli qiziq,
mavzusi emas.

| Joymee'da | Nima uchun ishlaydi | Yollada |
|---|---|---|
| Bosh sahifada katta «Xaritada ko'rish — Narxlar xaritada» kartasi, ichida kichik xarita va narx belgilari | Xaritaga kirish bitta bosishda; odam nima ko'rishini oldindan biladi | Bosh sahifadagi xarita kartasi «Uyim atrofida N ta ish» kartasiga aylanadi, uy nuqtasi va eng yaqin maoshlar bilan |
| Xaritada narx «pill» belgilari (sariq, uchli) | Narx — asosiy qaror omili, uni ochmasdan ko'rasiz | Bizda bor: maosh pill'lari. Endi masofa bilan to'ldiriladi |
| Xarita ustida segment tablar (Sotuv / Ijara / Kunlik / Xaridorlar) | Asosiy bo'linish bitta bosishda | Doimiy / Kunlik / Yarim kun / Vaxta tablari (`job_type`) |
| Tablar ostida filtr chiplari (Egasi, Ipotekaga) | Eng ko'p ishlatiladigan filtrlar ekranda | Radius chiplari: 2 / 5 / 10 / 20 km uyimdan |
| «Yaqinimda» tugmasi o'ng pastda | Joylashuvga qaytish | Bor. Unga «Uyim» rejimi qo'shiladi |
| «Topildi: 47 474 / Barcha e'lonlar: 84 660» + saralash | Natija hajmi ko'rinadi, ishonch beradi | Ro'yxat boshida «Topildi: N» va «Eng yaqin» saralash |
| VIP karusel, TOP / Yangi belgilar | Pullik ko'rinish — daromad manbai | TOP bizda bor (hozir to'xtatilgan). Premium bo'limi pastda |
| Pastki suzuvchi shisha navigatsiya, markazda «+» | Asosiy harakat — e'lon qo'shish | Ish beruvchi kabinetida «Vakansiya joylash» markazda (keyingi bosqich) |

Qo'shimcha skrinshot kerak bo'lgan ekranlar 9-bo'limda.

## 3. Bizni nima boshqa qiladi

1. **Uy nuqtasi.** Izlovchi uyini bir marta belgilaydi: GPS yoki xaritadan.
   Aniq nuqta faqat qurilmada saqlanadi. Bazaga ~500 m aniqlikda yaxlitlangan
   nuqta yoziladi. Uni faqat izlovchining o'zi va u ariza bergan vakansiya
   egasi ko'radi (`applicant_locations`, 0027).
2. **Har kartada masofa.** «Uyingizdan 3,2 km», rang bilan: yaqin (≤3 km),
   o'rtacha (≤8 km), uzoq. Masofa to'g'ri chiziq bo'yicha. Yo'l vaqtini
   o'ylab topmaymiz.
3. **Yo'l ko'rsatish.** Vakansiya sahifasida «Yo'lni ko'rish» tugmasi uydan
   ishgacha bo'lgan yo'nalishni Yandex Xaritalarda jamoat transporti rejimida
   ochadi (`rtext=…&rtt=mt`). Haqiqiy vaqtni Yandex o'zi ko'rsatadi.
   Mobil SDK'miz lite, unda marshrut yo'q, shuning uchun havola orqali.
4. **Radius va «Eng yaqin».** Qidiruvda ham, xaritada ham. Serverda
   `job_feed.lat/lng` bo'yicha to'rtburchak (bbox) bilan cheklanadi, keyin
   qurilmada aniq masofa bilan filtrlanadi va saralanadi.
5. **Ish beruvchi tomoni.** Nomzodlar masofa bo'yicha saralanadi (bor). Uy
   nuqtasi to'ldirilsa, u endi haqiqatan ishlaydi: hozir `profiles.lat/lng`
   ni hech narsa yozmayapti.
6. **Mijozlar ham.** Faqat kompaniyalar va vositachilar emas: oddiy odam ham
   «bir kunlik ish» (yuk tashish, ta'mir yordamchisi) joylaydi. Xaritadagi
   «Kunlik» tabi aynan shu uchun. Keyingi bosqichda: shaxs sifatida joylash
   (kompaniyasiz) — server o'zgarishi kerak, 8-bo'limda.

## 4. Har kirishda har xil: «Siz uchun» algoritmi

Bitta formula, ikki mijozda bir xil konstantalar (Dart + TS, testlar bilan).

```
ball(ish) = 3.0 · qiziqish(kategoriya)
          + 2.0 · yaqinlik          // 1 / (1 + km / 5); uy nuqtasi bo'lmasa 0
          + 1.5 · yangilik          // exp(-soat / 72)
          + 1.0 · maosh_mosligi     // kutilgan maoshga yaqinlik (bo'lsa)
          − 2.0 · yaqinda_ko'rilgan // oxirgi 3 kirishda tepada ko'rsatilgan
```

- **Qiziqish** qurilmadagi signallardan olinadi: ochish +1, saqlash +3,
  ariza +5, arxivga olish −4. Yarim yemirilish muddati 14 kun.
  `recommended_jobs` (rezyume bo'yicha) natijalari boshlang'ich signal bo'ladi.
- **Aylanish:** Gumbel-top-k tanlash. Har ishning kaliti
  `ball / T + Gumbel(urug')`, urug' esa kirish raqami. Natijada har kirishda
  boshqa tartib chiqadi, lekin mos ishlar baribir tepada qoladi.
- **Xilma-xillik:** birinchi 6 ta ichida bitta kategoriyadan ko'pi bilan 2 ta.
- Hammasi qurilmada ishlaydi, serverga yangi narsa kerak emas. Keyinroq
  signallarni serverga yig'ish mumkin (8-bo'lim).

**Tanlov hovuzi (2026-12-30).** Ilgari sayt eng yangi 24 ta, ilova 60 ta ish
ichidan tanlardi, shu sabab odam har kirganda deyarli bir xil ishlarni
ko'rardi. Endi butun bazadan tasodifiy bo'laklar qo'shiladi: shu haftadan 40,
hamma vaqtdan 40, qiziqqan ikki sohadan 15 tadan, uyi yaqinidan 25 ta. 200
kirishli hisobda (3 093 ta haqiqiy ish) ko'ringan har xil ishlar 24 tadan
787 taga chiqdi, ketma-ket ikki kirishda takrorlanish 9 tadan 3,3 tadan 0,6
taga tushdi.

## 5. Pullik qism (dizayn; hozircha yoqilmaydi)

To'lov infratuzilmasi bor, lekin to'xtatilgan (`listing_payment_required`,
0100). Merchant hisoblar ochilgach yoqiladi.

**Izlovchi uchun «Yolla Plus»**
- Yuqori maoshli vakansiyalar (kategoriyasidagi eng yuqori 10%) chiqishi
  bilan darhol xabar (Telegram + push).
- Arizasi ish beruvchi ro'yxatida «Faol nomzod» belgisi bilan ko'rinadi.
- Maosh tahlili: shu kasb uchun hududdagi oraliq.
- ⚠️ «Yuqori maoshli ishlarni faqat Plus egalari ko'radi» varianti 3-qoidaga
  zid: vakansiya hamma joyda darhol ko'rinishi shart. Bu variant tanlansa,
  qoidani egasi o'zgartirishi kerak. Tavsiya: yashirmaslik, tezlik va
  ko'rinish sotish.

**Ish beruvchi uchun «Yolla Pro»**
- Malakali nomzodlar bazasi: tekshirilgan, reytingi yuqori, tajribali
  ishchilar. Bepul tarifda karta anonim ko'rinadi (kasb, tajriba, masofa).
  Pro tarifda ism, aloqa va chatga taklif ochiladi.
- Server tomonda: `entitlements` jadvali + `security definer` RPC.
  Mijoz o'ziga huquq bera olmaydi (5-qoida).
- Vakansiyani TOP'ga ko'tarish (kod bor, to'xtatilgan).

## 6. Bosqichlar

| # | Ish | Server kerakmi | Holat |
|---|---|---|---|
| 1 | Uy nuqtasi (mobil + veb), bazaga yaxlitlangan yozuv | Yo'q (ustun bor) | Tayyor |
| 2 | Kartalarda masofa + rang, vakansiyada «Yo'lni ko'rish» | Yo'q | Tayyor |
| 3 | Radius + «Eng yaqin» saralash (qidiruv, xarita) | Yo'q (bbox) | Tayyor |
| 4 | «Siz uchun» aylanuvchi lenta | Yo'q | Tayyor |
| 5 | Xarita: tablar, ixcham kartalar, pin↔karta, veb xaritada uy | Yo'q | Tayyor |
| 6 | Signallarni serverga yig'ish, PostGIS radius RPC | Ha | Kutilmoqda |
| 7 | Shaxs sifatida «kunlik ish» joylash | Ha | Kutilmoqda |
| 8 | Plus / Pro (entitlements, to'lov) | Ha + merchant | Kutilmoqda |

## 7. Sifat

- Har yangi ekran `layout_sweep_test.dart` ga qo'shiladi (320 / 390 / 820,
  ×1.3 matn).
- Algoritm va masofa funksiyalari ikkala tilda bir xil test ma'lumotlari
  bilan tekshiriladi.
- Animatsiyalar `JzFadeSlideIn` va `prefers-reduced-motion` ni hurmat qiladi.

## 8. Serverga qoladiganlar

- `job_events` (ko'rish/saqlash/ariza) — algoritm uchun server signallari.
- `jobs_within(lat, lng, km)` RPC (PostGIS yoki earthdistance) — bbox o'rniga.
- `job_feed` ga shaxs sifatida joylangan e'lonlar (kompaniyasiz).
- `entitlements` + Plus/Pro to'lov oqimi.

## 9. Joymee'dan yana kerak bo'ladigan skrinshotlar

1. E'lon sahifasi (tafsilotlar, aloqa tugmalari, xaritadagi joyi).
2. Filtr oynasi to'liq.
3. VIP / TOP sotib olish ekrani va narxlari.
4. «Xaridorlar» tabi (talab e'lonlari qanday ko'rinadi).
5. «Sotuvchilar» va «Quruvchilar» sahifalari.
6. «+ Qo'shish» oqimi (e'lon joylash bosqichlari).
7. Profil va obuna/premium bo'limi (agar bo'lsa).
