# Sizdan kerak bo‘lgan sozlamalar

Kod tayyor. Quyidagilar server, Apple va Google kabinetlarida qilinadi. Kalitlarni yozishmalarga, GitHub’ga yoki ilova kodiga qo‘ymang: faqat Dokploy → Environment yoki admin panelga.

## 0. Deploy’dan oldin

- **Zaxira nusxa.** Dokploy’da supabase → Backups bo‘sh. Deploy bazaga 23 ta yangi migratsiyani (0128–0150) qo‘llaydi, shuning uchun avval nusxa oling.
- **Sayt.** #427 dan #433 gacha saytning 7 ta joylashi xato bilan tugagan: server faqat `webapp/` ni yig‘adi, testlar esa `../supabase` ni so‘raydi. Tuzatish `claude/web-build-fix` tarmog‘ida, main’ga hali qo‘shilmagan.
- **Tartib.** 0149 dan keyin admin panel ikkinchi tasdiqni (TOTP) talab qiladi, uni sozlash sahifasi yangi saytda. Backend va saytni ketma-ket joylang.

## 1. Apple orqali kirish

Apple’ni Google’dan **oldin yoki u bilan birga** yoqing: App Store’da Google bo‘lsa, Apple ham bo‘lishi shart.

1. Apple Developer → Identifiers → `io.jobzone.jobzone` → **Sign in with Apple** ni yoqing.
2. Auth serverda `GOTRUE_EXTERNAL_APPLE_ENABLED=true` va `GOTRUE_EXTERNAL_APPLE_CLIENT_ID=io.jobzone.jobzone`.
3. Android va veb uchun qo‘shimcha: Services ID (client ID ro‘yxatiga vergul bilan qo‘shiladi) va `.p8` kalitdan yasalgan `GOTRUE_EXTERNAL_APPLE_SECRET`. iPhone’dagi kirishga bu sir kerak emas.

⚠️ `docs/self-hosting.md` jadvalida Apple yo‘q, compose fayli esa repoda emas. O‘zgaruvchilar `auth` servisiga yetib borishini Dokploy’da tekshiring.

## 2. Google orqali kirish

23.12 da serverda ko‘rilgan holat: `auth` servisida Google ulanishi yozilgan, lekin o‘chiq. Kod o‘zgarishi kerak emas.

1. Client. Eski client (`445301537589-…`) loyihasiga Chrome’dagi hozirgi Google hisobida ruxsat yo‘q. Ikki yo‘l bor:
   - o‘sha loyiha egasi bo‘lgan hisob bilan kirish, yoki
   - yangi client ochish: Google Cloud → Google Auth Platform → Clients → **Web application**.
2. Authorized redirect URI: `https://yolla-api.oymoysklad.com/auth/v1/callback`
3. Dokploy → yolla → supabase → Environment: `GOOGLE_ENABLED=true`, `GOOGLE_CLIENT_ID`, `GOOGLE_SECRET`.
4. `ADDITIONAL_REDIRECT_URLS` ichida `io.jobzone.jobzone://**` borligini tekshiring.
5. **Deploy**, avval 0-bo‘limni o‘qing.

⚠️ Eski Supabase loyihasida (`nzxdnsxwxrstcrumwzwu`) haqiqiy foydalanuvchilar bor. Uni sinov uchun ishlatmang va o‘chirmang.

## 3. Telegram Gateway (kirish kodi)

23.12 da ko‘rilgan holat: admin panelda Gateway tokeni **kiritilmagan**. Server eski ulanishda: kodni bazadagi `send_sms_telegram` funksiyasi yuboradi.

1. [gateway.telegram.org](https://gateway.telegram.org): hisob, balans, API tokeni. Bu bot tokeni **emas**.
2. Dokploy → yolla → supabase → Environment: `TELEGRAM_GATEWAY_TOKEN` va `SEND_SMS_HOOK_ENABLED=true`, keyin **Deploy**.
3. Admin paneldagi token hozircha yetarli emas: uni faqat yangi HTTP hook o‘qiydi, bazadagi funksiya o‘qimaydi.

Keyinroq, Eskiz zaxirasi kerak bo‘lganda, HTTP hook’ga o‘tiladi: compose’ga `GOTRUE_HOOK_SEND_SMS_SECRETS`, funksiyaga `SEND_SMS_HOOK_SECRET` qo‘shiladi, `SEND_SMS_HOOK_URI` o‘zgaradi. Ikkisini birga ishlatmang.

## 4. Eskiz (zaxira SMS)

`ESKIZ_TOKEN`, `ESKIZ_SENDER`, `ESKIZ_OTP_TEMPLATE`. Shablon Eskiz’da tasdiqlangan bo‘lsin va unda aynan bitta `{code}` tursin. Token muddati tugashidan oldin yangilanadi.

PR #434 shu yetkazish yo‘lini tuzatadi: raqam almashtirilganda kod yangi raqamga boradi, Telegram rad etsa Eskiz’ga o‘tiladi. Merge’dan keyin Dokploy’da backend **Deploy** kerak.

## 5. TestFlight

1. Xcode → Settings → Accounts: Apple Developer hisobi.
2. Apple Developer: App ID `io.jobzone.jobzone` (Sign in with Apple, Push Notifications, Associated Domains).
3. App Store Connect: “Yolla” ilovasi va API kaliti (Team Key, **Admin**).
4. GitHub → Settings → Secrets: `APP_STORE_CONNECT_ISSUER_ID`, `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_PRIVATE_KEY`, `APPLE_TEAM_ID`.
5. Actions → **iOS TestFlight**, avval `upload` o‘chiq holda.
6. Push uchun: Firebase → Cloud Messaging → APNs kaliti, serverda `FCM_SERVICE_ACCOUNT`.
