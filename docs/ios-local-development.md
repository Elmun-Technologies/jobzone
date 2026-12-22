# Yolla’ni Mac’da ishga tushirish (iOS)

## Eng tez yo‘l

```bash
bash scripts/run-ios-local.sh
```

Skript Xcode va Flutter’ni tekshiradi, sozlamalarni yozadi, simulyatorni ochadi, ilovani manba koddan yig‘ib ishga tushiradi. Keyin Xcode’da **Command + R** ishlaydi.

| Buyruq | Vazifasi |
|---|---|
| `run-ios-local.sh` | Sozlash, yig‘ish, ishga tushirish |
| `run-ios-local.sh --all` | Shu va barcha tekshiruvlar |
| `run-ios-local.sh --check` | Format, analyze, testlar, imzosiz Release |
| `run-ios-local.sh --setup` | Faqat Xcode loyihasini tayyorlash |
| `run-ios-local.sh --device "iPhone 17e"` | Boshqa simulyator |

Loglar: `reports/ios-qa/logs/` (git’ga tushmaydi). Avval `status.tsv` faylini oching: qaysi bosqich o‘tgani va qaysi biri to‘xtagani shu yerda.

## Versiyalar

- **Flutter 3.44.9**, repo yonidagi `../flutter` papkasida. Boshqa joy kerak bo‘lsa `YOLLA_FLUTTER_DIR` ni bering. Kompyuterdagi boshqa Flutter’ga tegilmaydi.
- CI 3.44.2 va Xcode 26 da yig‘adi. Xcode 27 uchun kamida 3.44.8 kerak: undan oldingi versiyalar simulyator yig‘ishida `lipo` xatosi bilan to‘xtaydi.
- Eng past iOS versiyasi 15.0. CocoaPods kerak emas: hamma plagin Swift Package orqali keladi. `Podfile` qo‘shmang.

## Xcode’dan ishga tushirish

1. `open ios/Runner.xcworkspace` (`Runner.xcodeproj` emas).
2. Yuqorida **Runner** sxemasi va iPhone simulyatorini tanlang.
3. **Command + R**.

Xcode 27 da simulyator **Device Hub** ilovasida ochiladi, alohida Simulator ilovasi yo‘q. Shu sabab `flutter devices` va `flutter run` simulyatorni ko‘rmasligi mumkin. Skript `flutter build` va `simctl` bilan ishlaydi, bunga bog‘liq emas.

### Backend sozlamalari Xcode’ga qanday yetadi

`env/local.json` → `ios/Flutter/LocalDefines.xcconfig` → `Debug.xcconfig` / `Release.xcconfig`. Ikkala local fayl git’ga tushmaydi. `flutter build --dart-define…` bilan berilgan qiymat ulardan ustun turadi, shuning uchun CI o‘zgarmaydi.

`env/local.json` birinchi marta `ios-build.yml` dagi ochiq qiymatlardan yaratiladi. O‘zgartirsangiz, skriptni qayta ishga tushiring. Faqat ilova o‘qiydigan ochiq kalitlar qabul qilinadi: `service_role` kaliti rad etiladi. Server kalitlarini, parol va tokenlarni bu yerga yozmang.

⚠️ Bu haqiqiy backend. Simulyatorda e’lon joylash, ariza yuborish yoki SMS so‘rash haqiqiy foydalanuvchilarga ko‘rinadi.

## Kirish

- **Telefon**: kod Telegram’ga, qayta so‘ralganda (sozlangan bo‘lsa) Eskiz SMS orqali keladi. Qayta so‘rash 60 soniyadan keyin.
- **Google**: brauzerda ochiladi va `io.jobzone.jobzone://login-callback` orqali qaytadi. Bu manzil Supabase Auth ruxsat ro‘yxatida bo‘lishi kerak.
- **Apple**: simulyatorda avval Settings’da Apple hisobiga kiring. Haqiqiy telefonda “Sign in with Apple” huquqi bor to‘lovli jamoa kerak.
- Server sozlamalari: [auth-release.md](auth-release.md).

## Haqiqiy iPhone

1. Xcode → Settings → Accounts: Apple hisobini qo‘shing.
2. iPhone’ni kabel bilan ulang, **Trust** ni bosing, Settings → Privacy & Security → **Developer Mode** ni yoqing.
3. Runner → Signing & Capabilities → **Team** ni tanlang. Bundle ID `io.jobzone.jobzone` o‘zgarmaydi.

Bepul Apple hisobi (Personal Team) yetmaydi: Push Notifications, Associated Domains va Sign in with Apple uchun **Apple Developer Program** kerak. Yig‘ilishi uchun bu huquqlarni o‘chirmang. Tanlangan Team `project.pbxproj` ga yoziladi: uni alohida ko‘rib chiqing.

## Ko‘p uchraydigan xatolar

| Belgi | Yechim |
|---|---|
| “Ilova sozlanmagan” ekrani | `run-ios-local.sh --setup` |
| `Generated.xcconfig` topilmadi | `run-ios-local.sh --setup` |
| `Binary … does not contain architecture` | Flutter eski: skript bergan 3.44.9 dan foydalaning |
| `Unable to find application named 'Simulator'` | Xcode 27: `open -a DeviceHub` |
| Swift paketlar yuklanmadi | Internetni tekshiring, Xcode → File → Packages → Resolve Package Versions |
| Simulyator yo‘q | Xcode → Settings → Components → iOS |
| `pubspec.lock` mos emas | O‘zgarish kerak bo‘lsa `flutter pub get`, keyin `pubspec.lock` ni alohida ko‘rib chiqing |

`flutter clean` ni faqat boshqa yechim qolmaganda ishlating. Undan keyin `--setup` kerak.

## TestFlight

Tartib [ios-release.md](ios-release.md) da. Qisqasi: Apple Developer Program, App ID va App Store Connect yozuvi, API kaliti va 4 ta GitHub siri. So‘ng Actions → **iOS TestFlight**. `upload` ni faqat tarqatishga tayyor bo‘lganda yoqing.

## Loyihani yangilash

```bash
git status                       # avval o‘z o‘zgarishlaringizni saqlang
git fetch origin
git merge origin/main
bash scripts/run-ios-local.sh --all
```

`git reset --hard` ishlatmang: saqlanmagan ish yo‘qoladi.
