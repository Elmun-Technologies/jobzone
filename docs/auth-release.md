# Kirish, tiklash va Android sinovi

## Xizmatlarni yoqish

1. Avval sinov muhitida email jo‘natish, tasdiqlash va qaytish manzillarini tekshiring. SMTP bo‘lmasa email orqali tiklash ishlamaydi. Emailni avtomatik tasdiqlashni o‘chiring. Sinov hisobidan tasdiqlash havolasini haqiqiy telefonda oching.
2. GoTrue’da TOTP ro‘yxatdan o‘tkazish va tekshirish yoqilgan bo‘lsin. Alohida, vakolatli ikkinchi administrator bilan tiklash tartibini tekshiring. 0149 dan so‘ng eski administrator sessiyalari yangi tasdiqsiz ishlamaydi. Veb yangilanishi bilan bir vaqtda joriy qiling. 0149 va 0150 ni tartibda qo‘llang. PostgREST sxemasini yangilang. Admin ishlatadigan Edge funksiyalarni ham qayta joylang.
3. Administrator /uz/admin orqali kiradi. Tasdiqlovchi ilovaga bir martalik sozlash kalitini qo‘shadi. Kalitni yozishmalar, skrinshotlar yoki jurnalga qo‘ymang. Birinchi omil bilan kompaniya arizalari ochilmasligini, TOTP dan so‘ng ochilishini va vakolat bekor qilingach yopilishini sinang.
4. Ish beruvchi sifatida boshlangan e’lonning qoralamasi, telefon, Google va email orqali qaytishni tekshiring. Yangi hisob ochishdan oldin mavjud hisobga bog‘langan usuldan foydalaning. Sozlamalarda avval tiklash emailini tasdiqlang. Raqam yo‘qolganda avvalgi email orqali kirib, yangi raqamni kod bilan tekshiring. Eski sessiyalarning yangilanishi bekor qilinadi, mavjud qisqa muddatli JWT amal muddati tugaguncha saqlanishi mumkin. Boshqa profilga tegishli kontaktlar avtomatik birlashtirilmaydi.
5. 0149 profil ko‘rinishi va hudud almashish tanlovining keyingi o‘zgarishlarini qayd etadi. Eski yozuvlardan rozilik hosil qilmaydi. Bu tarix alohida huquqiy roziliklar, jumladan voyaga yetmaganlar bo‘yicha tasdiq o‘rnini bosmaydi.

## Telegram va Eskiz

Yangi yetkazish tartibi faqat HTTP Send SMS hook uchun. Avvalgi pg_net hook faqat so‘rovni navbatga qo‘yadi. Ikkisini bir vaqtda ishlatmang.

- Sinov muhitiga send-sms-hook funksiyasini joylang. Supabase Auth’da Send SMS HTTP hook manzilini ushbu funksiyaga yo‘naltiring. Self-hosted GoTrue uchun GOTRUE_HOOK_SEND_SMS_ENABLED, GOTRUE_HOOK_SEND_SMS_URI va GOTRUE_HOOK_SEND_SMS_SECRETS sozlanadi. Standart webhook uchun yaratilgan imzo sirini funksiyaga SEND_SMS_HOOK_SECRET sifatida ham bering. JWT o‘rniga imzo va vaqt tekshiriladi. Supabase URL va service role kaliti faqat serverda turadi.
- Dokploy → yolla → supabase tarkibidagi Auth va functions servislariga quyidagi o‘zgaruvchilarni ulang. Environment bo‘limidagi qiymatlar tegishli konteynerga uzatilganini tekshiring. HTTP manzil faqat yopiq Docker tarmog‘i uchun. Sinov GoTrue v2.197.0 da o‘tdi. Raqam almashtirishda aynan `sms.phone` yuboriladigan versiya kerak. Eski versiya bilan ushbu imkoniyatni yoqmang.

```yaml
services:
  auth:
    environment:
      GOTRUE_EXTERNAL_PHONE_ENABLED: "true"
      GOTRUE_SMS_AUTOCONFIRM: "false"
      GOTRUE_SMS_OTP_LENGTH: "6"
      GOTRUE_SMS_MAX_FREQUENCY: "60s"
      GOTRUE_SMS_OTP_EXP: "300"
      GOTRUE_HOOK_SEND_SMS_ENABLED: "true"
      GOTRUE_HOOK_SEND_SMS_URI: http://functions:9000/send-sms-hook
      GOTRUE_HOOK_SEND_SMS_SECRETS: ${SEND_SMS_HOOK_SECRET:?}
  functions:
    environment:
      SEND_SMS_HOOK_SECRET: ${SEND_SMS_HOOK_SECRET:?}
      TELEGRAM_GATEWAY_TOKEN: ${TELEGRAM_GATEWAY_TOKEN:-}
      ESKIZ_TOKEN: ${ESKIZ_TOKEN:-}
      ESKIZ_SENDER: ${ESKIZ_SENDER:-}
      ESKIZ_OTP_TEMPLATE: ${ESKIZ_OTP_TEMPLATE:-}
```

- Mavjud Compose xizmatlari ichidagi mos kalitlarni o‘zgartiring. Qolgan sozlamalarni saqlang. Faqat shu marshrutga imzolangan so‘rov JWT talab qilmasdan yetib borishi kerak. Boshqa funksiyalar himoyasini saqlang. Imzosiz so‘rov javobida `error.http_code = 401` qaytishini tekshiring. Xato bo‘lsa vaqtincha telefon orqali tiklashni yopib, oldingi sinov konfiguratsiyasiga qayting.
- Telegram Gateway alohida hisob, bot tokeni mos kelmaydi. Integratsiyalar paneli yoki TELEGRAM_GATEWAY_TOKEN orqali sozlang. Tasdiqlangan hisob va balansni tekshiring.
- Eskiz uchun ESKIZ_TOKEN, ESKIZ_SENDER va ESKIZ_OTP_TEMPLATE serverga beriladi. Eskiz tasdiqlagan shablonda aynan bitta {code} joyi bo‘lsin. Eskiz tokeni muddatidan oldin almashtirilishi kerak. Sozlanmagan kanalga SMS ketmaydi.
- Telefon uchun GoTrue SMS yuborish cheklovi kamida 60 soniya, OTP uzunligi 6 raqam bo‘lsin. 0150 qo‘shimcha ravishda bir foydalanuvchi uchun soatiga 5 ta so‘rovni qabul qiladi. Oxirgi 5 daqiqa ichida kod qayta so‘ralsa, sozlangan Eskiz xizmatidan foydalanadi. SMS faqat +998 raqamlariga. Telegram aniq rad etsa SMS sinab ko‘riladi. So‘rov yuborilgandan keyingi noaniq javobda avtomatik ikkinchi yuborish yo‘q. Eskiz navbatga olgani telefonga yetkazilganini isbotlamaydi.
- Qabul sinovi uchun ruxsatli test raqami bilan birinchi kodni Telegramda, qayta so‘rovni SMS orqali tekshiring. Eski va muddati o‘tgan kodlar qabul qilinmasin. Xatoda provayderning maxfiy ma’lumotlari ko‘rinmasin. Hech qachon kod yoki kalitni logga yozmang.

## Android

- Build Android App Bundle jarayonida offline_signing tanlansa imzosiz AAB hosil bo‘ladi. Uni egasi nazorat qiladigan PKCS12 upload kaliti bilan imzolang. Google Play App Signing uchun Play yaratgan alohida ilova imzosidan foydalaning. Birinchi yuklashdan keyin ayni upload sertifikatini saqlang. Keyingi yuklashda versionCode yuqoriroq bo‘lsin.
- APK testi uchun alohida yolla-test aliasli PKCS12 ishlating. Avtomatik nashr uchun faqat main tarmog‘ida ANDROID_APK_KEYSTORE_BASE64 va ANDROID_APK_PASSWORD sirlari hamda ANDROID_APK_CERT_SHA256 o‘zgaruvchisi kerak. Parol kamida 20 ta lotin harfi, raqam, pastki chiziq yoki defisdan iborat. Sirlar konfiguratsiyasiz build artefakti test kaliti bilan yig‘iladi, apk-latest almashtirilmaydi.
- Emulyatordagi Android 15 sinovi sovuq ishga tushirish, aloqa yo‘qligi, kattalashtirilgan shrift va o‘sha paketni ustidan o‘rnatishni tekshiradi. U haqiqiy telefon, eski imzo bilan yangilash yoki haqiqiy OTP sinovi emas. APK, Play va debug kanallari imzolari farq qiladi. Kanalni almashtirishdan oldin foydalanuvchi ma’lumotlarini sinxronlash zarur.
