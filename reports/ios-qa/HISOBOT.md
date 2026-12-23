# Yolla iOS: sinov hisoboti

**Sana:** 2026-12-22, yangilandi 2026-12-23 · **Tarmoq:** `claude/ios-local-development`

## Xulosa

Yolla manba koddan yig‘ildi va iPhone 18 Pro simulyatorida (iOS 27.3) ishladi: ochildi, yopilib qolmadi, til tanlashdan kirish ekranigacha o‘tildi. **Kirishdan keyingi ekranlar hali ko‘rilmagan**: ularga faqat haqiqiy hisob bilan kiriladi.

**Tuzatilgan kod GitHub’da to‘liq tekshiruvdan o‘tdi:** 536 ta test, `flutter analyze`, format, iOS va Android yig‘ish. Mac’dagi simulyatorda esa hali 22-dekabrdagi eski yig‘ma turibdi, tuzatishlar ekranda ko‘rilmagan.

## Holat

✅ tekshirildi · 🟡 qisman · 🔴 ishlamaydi yoki to‘siq bor · ⚪ sinalmagan

| Component | Status | Evidence | Remaining issue |
|---|---|---|---|
| Development environment | ✅ | macOS 27.2.1, arm64 | – |
| Xcode | 🟡 | 27.3, `Runner.xcworkspace` ochildi | Run tugmasi hali bosilmagan |
| Flutter | ✅ | 3.44.9, faqat `~/Yolla/flutter` ichida | CI 3.44.2 da, u Xcode 27 bilan ishlamaydi |
| CocoaPods | ✅ | Kerak emas: plaginlar Swift Package orqali | – |
| iOS Simulator | ✅ | iPhone 18 Pro, `screenshots/01`–`08` | Faqat bitta qurilma |
| iOS Release Build | ✅ | Tuzatilgan kod, imzosiz: GitHub Actions 51243908719 | – |
| Backend | 🟡 | 0150 gacha migratsiyalar serverda, zaxira nusxa R2’da, saytda e’lonlar chiqadi | Storage, Realtime ko‘rilmagan |
| Telegram OTP | 🟡 | Token serverda (`telegram gateway token set`), izolyatsiyada sinov o‘tdi | Haqiqiy kod bilan sinov |
| Eskiz SMS | 🟡 | Izolyatsiyada: funksiya testlari o‘tdi (CI) | Server sozlamasi va ruxsatli raqam |
| Google Sign-In | 🟡 | Serverda yoqilgan, Google sahifasi simulyatorda ochildi | Oxirigacha kirish tasdiqlanmagan |
| Apple Sign-In | 🔴 | Belgi qora fonda ko‘rinmasdi (`06`) | Kod tuzatildi, serverda yoqilgani noma’lum |
| Job seeker features | 🟡 | Izolyatsiyada server mantiqi, ekranlar ko‘rilmagan | Hisob bilan sinash |
| Employer features | 🟡 | Izolyatsiyada server mantiqi, ekranlar ko‘rilmagan | Sinov hisobi kerak |
| Maps | ⚪ | Yandex MapKit yig‘ildi | Ekranda ko‘rilmagan |
| Geolocation | ⚪ | Kod: rad etilsa ilova davom etadi, nuqta ~1 km gacha yaxlitlanadi | 5 shahar bilan sinov |
| Notifications | ⚪ | Firebase yig‘ildi | Haqiqiy iPhone kerak |
| UI/UX | 🟡 | uz/ru/en, qorong‘i rejim | Kichik iPhone, iPad, yorug‘ rejim |
| Performance | ⚪ | Safari’dan qaytish ishladi | O‘lchanmagan |
| Security | 🟡 | Kod ko‘rib chiqildi | Pastdagi 1–2-band |
| Physical iPhone readiness | 🔴 | iPhone ulanmagan, imzo sertifikati 0 ta | Xcode’da Apple hisobi va Team |
| TestFlight readiness | 🔴 | Workflow tayyor | GitHub’da 4 ta Apple siridan birortasi yo‘q |

## Tuzatilgan xatolar

| Xato | Tuzatish |
|---|---|
| Serverda o‘chiq Google tugmasi xom JSON xatoni ochardi | Ilova faqat serverda yoqilgan usullarni ko‘rsatadi (veb-saytdagi qoida) |
| Apple belgisi qorong‘i rejimda ko‘rinmasdi | Rang mavzudan olinadi, test qo‘shildi |
| Apple oynasini yopish “noma’lum xato” ko‘rsatardi | Xabar chiqmaydi, test qo‘shildi |
| Huquqiy matn “Kod yuborish” tugmasiga yopishgan edi | Oraliq qo‘shildi (2 ekran) |
| “Kirish” va shunga o‘xshash havolalar VoiceOver’da tugma emas edi | Tugma deb e’lon qilinadi, test qo‘shildi |
| Olingan e’lonlarda telefon tugmasi yo‘q edi, faqat Telegram chiqardi | Qo‘ng‘iroq tugmasi qo‘shildi, test qo‘shildi |
| Android’da vibratsiya sezilmasdi | Ilova vibratorni o‘zi boshqaradi, emulyatorda tekshirildi |
| Apple bergan ism saqlanmasdi, keyin qayta so‘ralardi | Profilga yoziladi, test qo‘shildi |
| Email kodini darhol qayta so‘rash mumkin edi, server rad etardi | 60 soniyalik hisob, test qo‘shildi |
| Xcode’dan ishga tushganda backend sozlamalari yo‘qolishi mumkin edi | `LocalDefines.xcconfig` |
| Mac’da `flutter analyze` `build/` ichidagi begona fayllarda to‘xtardi | `build/` chiqarib tashlandi |
| Accessibility testi Mac’da SQLite sababli yiqilardi | Test muhiti to‘ldirildi, talablar o‘zgarmadi |

## Ochiq qolgan masalalar

1. **Sessiya oddiy xotirada.** Kirish tokeni Keychain’da emas, `UserDefaults` da saqlanadi. Yangi paket kerak, shu sabab alohida qaror.
2. **Android telefonida** vibratsiya va qo‘ng‘iroq tugmasi hali sinalmagan.
3. **PR #434 ochiq**: faqat server va vebga tegadi, bu tarmoq bilan umumiy fayli yo‘q.

Server, Apple va Google sozlamalari: [SOZLASH.md](SOZLASH.md).

## Izolyatsiyadagi tekshiruvlar (haqiqiy serversiz)

Bular server mantiqini isbotlaydi, iPhone ekranlarini emas. Shuning uchun pastdagi foizga qo‘shilmagan.

| Tekshiruv | Qayerda | Natija |
|---|---|---|
| 149 ta migratsiya va 47 ta SQL test: RLS, vakansiya, ariza, kunlik ish, xarita, tavsiyalar, bildirishnoma | Vaqtinchalik PostgreSQL 16, 2026-12-23 | ✅ 47 / 47 |
| Kompaniya → vakansiya → ariza → suhbat → taklif → ishga olish, kompaniyaga da’vo, OTP | CI: Supabase Auth + PostgREST, `main` 76bf868b | ✅ |
| Server funksiyalari (webhook, to‘lov, AI, Telegram, SMS) | CI, `main` 76bf868b | ✅ |

Ilovani shu izolyatsiyaga ulab bo‘lmadi: Mac’da Docker yo‘q.

## Testlar

| Tekshiruv | Birinchi marta, Mac | Tuzatilgan kod, GitHub |
|---|---|---|
| Kod formati | ✅ | ✅ |
| `flutter analyze` | 🔴 77 ta | ✅ 0 ta |
| `flutter test` | 🔴 521 o‘tdi, 1 yiqildi | ✅ 536 / 536 |
| iOS Release va simulyator | ✅ | ✅ |
| Android AAB | – | ✅ (sinov imzosi) |

GitHub’da Flutter 3.44.2 va Linux. Mac uchun tuzatilgan accessibility testi Mac’ning o‘zida qayta o‘tkazilmagan. Repoda `integration_test` yo‘q.

## Tayyorlik foizi

Foiz = jonli tekshirib o‘tilgan bandlar / jami bandlar. Bu ilova sifatining emas, **isbotlangan qismining** o‘lchovi.

| Yo‘nalish | Bandlar | Foiz |
|---|---|---|
| Muhit | 6 / 6 | 100% |
| Yig‘ish (simulyator, Release, Xcode Run, tuzatilgan kod) | 3 / 4 | 75% |
| Avtomatik tekshiruvlar | 4 / 4 | 100% |
| Backend | 🟡 | 0150 gacha migratsiyalar serverda, zaxira nusxa R2’da, saytda e’lonlar chiqadi | Storage, Realtime ko‘rilmagan |
| Kirish va ro‘yxatdan o‘tish | 3 / 10 | 30% |
| Ish qidiruvchi | 0 / 15 | 0% |
| Ish beruvchi | 0 / 12 | 0% |
| Xarita va geolokatsiya | 0 / 10 | 0% |
| UI/UX | 4 / 9 | 44% |
| Barqarorlik va tezlik | 1 / 8 | 13% |
| iPhone va TestFlight | 1 / 6 | 17% |
| **Jami** | **24 / 90** | **27%** |

## Keyingi qadam

```bash
bash ~/Yolla/jobzone/scripts/run-ios-local.sh --all
```

So‘ng simulyatorda o‘z hisobingiz bilan kiring: qolgan ekranlar shundan keyin tekshiriladi.
