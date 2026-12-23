# Yolla iOS: sinov hisoboti

**Sana:** 2026-12-22, yangilandi 2026-12-23 · **Kod:** `main` 76bf868b + `ios-local-development` tarmog‘i (GitHub’ga yuborilmagan)

## Xulosa

Yolla manba koddan yig‘ildi va iPhone 18 Pro simulyatorida (iOS 27.3) ishladi: ochildi, yopilib qolmadi, til tanlashdan kirish ekranigacha o‘tildi. **Kirishdan keyingi ekranlar hali ko‘rilmagan**: ularga faqat haqiqiy hisob bilan kiriladi.

⚠️ Quyidagi tuzatishlar kodga yozildi, lekin ular bilan ilova **hali qayta yig‘ilmagan** va testlar qayta o‘tkazilmagan.

## Holat

✅ tekshirildi · 🟡 qisman · 🔴 ishlamaydi yoki to‘siq bor · ⚪ sinalmagan

| Component | Status | Evidence | Remaining issue |
|---|---|---|---|
| Development environment | ✅ | macOS 27.2.1, arm64 | – |
| Xcode | 🟡 | 27.3, `Runner.xcworkspace` ochildi | Run tugmasi hali bosilmagan |
| Flutter | ✅ | 3.44.9, faqat `~/Yolla/flutter` ichida | CI 3.44.2 da, u Xcode 27 bilan ishlamaydi |
| CocoaPods | ✅ | Kerak emas: plaginlar Swift Package orqali | – |
| iOS Simulator | ✅ | iPhone 18 Pro, `screenshots/01`–`08` | Faqat bitta qurilma |
| iOS Release Build | ✅ | Imzosiz, 91 MB (tuzatishlardan oldingi kod) | Qayta yig‘ish kerak |
| Backend | 🟡 | HTTPS va Auth javob berdi | REST, Storage, Realtime ko‘rilmagan |
| Telegram OTP | 🟡 | Izolyatsiyada: Auth + hook sinovi o‘tdi (CI). Ilovada bo‘sh raqam rad etildi | Haqiqiy kod bilan sinov |
| Eskiz SMS | 🟡 | Izolyatsiyada: funksiya testlari o‘tdi (CI) | Server sozlamasi va ruxsatli raqam |
| Google Sign-In | 🔴 | Server: `provider is not enabled` (`08`) | Serverda yoqish |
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
| TestFlight readiness | 🔴 | Workflow tayyor | GitHub sirlari tekshirilmagan |

## Tuzatilgan xatolar

| Xato | Tuzatish |
|---|---|
| Serverda o‘chiq Google tugmasi xom JSON xatoni ochardi | Ilova faqat serverda yoqilgan usullarni ko‘rsatadi (veb-saytdagi qoida) |
| Apple belgisi qorong‘i rejimda ko‘rinmasdi | Rang mavzudan olinadi, test qo‘shildi |
| Apple oynasini yopish “noma’lum xato” ko‘rsatardi | Xabar chiqmaydi, test qo‘shildi |
| Huquqiy matn “Kod yuborish” tugmasiga yopishgan edi | Oraliq qo‘shildi (2 ekran) |
| “Kirish” va shunga o‘xshash havolalar VoiceOver’da tugma emas edi | Tugma deb e’lon qilinadi, test qo‘shildi |
| Apple bergan ism saqlanmasdi, keyin qayta so‘ralardi | Profilga yoziladi, test qo‘shildi |
| Email kodini darhol qayta so‘rash mumkin edi, server rad etardi | 60 soniyalik hisob, test qo‘shildi |
| Xcode’dan ishga tushganda backend sozlamalari yo‘qolishi mumkin edi | `LocalDefines.xcconfig` |
| Mac’da `flutter analyze` `build/` ichidagi begona fayllarda to‘xtardi | `build/` chiqarib tashlandi |
| Accessibility testi Mac’da SQLite sababli yiqilardi | Test muhiti to‘ldirildi, talablar o‘zgarmadi |

## Ochiq qolgan masalalar

1. **Sessiya oddiy xotirada.** Kirish tokeni Keychain’da emas, `UserDefaults` da saqlanadi. Yangi paket kerak, shu sabab alohida qaror.
2. **CI’dagi oxirgi iOS yig‘ish bekor bo‘lgan**: GitHub’da bo‘sh macOS serveri topilmagan. Kod xatosi emas.
3. **PR #433** `main` da. **PR #434 ochiq**: faqat server va vebga tegadi, bu tarmoq bilan umumiy fayli yo‘q.

Server, Apple va Google sozlamalari: [SOZLASH.md](SOZLASH.md).

## Izolyatsiyadagi tekshiruvlar (haqiqiy serversiz)

Bular server mantiqini isbotlaydi, iPhone ekranlarini emas. Shuning uchun pastdagi foizga qo‘shilmagan.

| Tekshiruv | Qayerda | Natija |
|---|---|---|
| 149 ta migratsiya va 47 ta SQL test: RLS, vakansiya, ariza, kunlik ish, xarita, tavsiyalar, bildirishnoma | Vaqtinchalik PostgreSQL 16, 2026-12-23 | ✅ 47 / 47 |
| Kompaniya → vakansiya → ariza → suhbat → taklif → ishga olish, kompaniyaga da’vo, OTP | CI: Supabase Auth + PostgREST, `main` 76bf868b | ✅ |
| Server funksiyalari (webhook, to‘lov, AI, Telegram, SMS) | CI, `main` 76bf868b | ✅ |

Ilovani shu izolyatsiyaga ulab bo‘lmadi: Mac’da Docker yo‘q.

## Testlar (birinchi ishga tushirish)

| Tekshiruv | Natija |
|---|---|
| Kod formati | ✅ |
| Skript testlari | ✅ |
| `flutter analyze` | 🔴 77 ta, bittasi yangi testda, qolgani `build/` ichida |
| `flutter test` | 🔴 521 o‘tdi, 1 yiqildi (Mac’dagi test muhiti) |
| Simulyator yig‘ish | ✅ |
| Release yig‘ish | ✅ |

Repoda `integration_test` yo‘q, shuning uchun integratsiya testi o‘tkazilmagan.

## Tayyorlik foizi

Foiz = jonli tekshirib o‘tilgan bandlar / jami bandlar. Bu ilova sifatining emas, **isbotlangan qismining** o‘lchovi.

| Yo‘nalish | Bandlar | Foiz |
|---|---|---|
| Muhit | 6 / 6 | 100% |
| Yig‘ish (simulyator, Release, Xcode Run, tuzatilgan kod) | 2 / 4 | 50% |
| Avtomatik tekshiruvlar | 2 / 4 | 50% |
| Backend | 2 / 6 | 33% |
| Kirish va ro‘yxatdan o‘tish | 3 / 10 | 30% |
| Ish qidiruvchi | 0 / 15 | 0% |
| Ish beruvchi | 0 / 12 | 0% |
| Xarita va geolokatsiya | 0 / 10 | 0% |
| UI/UX | 4 / 9 | 44% |
| Barqarorlik va tezlik | 1 / 8 | 13% |
| iPhone va TestFlight | 1 / 6 | 17% |
| **Jami** | **21 / 90** | **23%** |

## Keyingi qadam

```bash
bash ~/Yolla/jobzone/scripts/run-ios-local.sh --all
```

So‘ng simulyatorda o‘z hisobingiz bilan kiring: qolgan ekranlar shundan keyin tekshiriladi.
