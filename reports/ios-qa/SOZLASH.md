# Sizdan kerak bo‘lgan sozlamalar

Kod tayyor. Quyidagilar server, Apple va Google kabinetlarida qilinadi. Kalitlarni yozishmalarga, GitHub’ga yoki ilova kodiga qo‘ymang: faqat Dokploy → Environment yoki admin panelga.

## 1. Apple orqali kirish

Apple’ni Google’dan **oldin yoki u bilan birga** yoqing: App Store’da Google bo‘lsa, Apple ham bo‘lishi shart.

1. Apple Developer → Identifiers → `io.jobzone.jobzone` → **Sign in with Apple** ni yoqing.
2. Auth serverda `GOTRUE_EXTERNAL_APPLE_ENABLED=true` va `GOTRUE_EXTERNAL_APPLE_CLIENT_ID=io.jobzone.jobzone`.
3. Android va veb uchun qo‘shimcha: Services ID (client ID ro‘yxatiga vergul bilan qo‘shiladi) va `.p8` kalitdan yasalgan `GOTRUE_EXTERNAL_APPLE_SECRET`. iPhone’dagi kirishga bu sir kerak emas.

⚠️ `docs/self-hosting.md` jadvalida Apple yo‘q, compose fayli esa repoda emas. O‘zgaruvchilar `auth` servisiga yetib borishini Dokploy’da tekshiring.

## 2. Google orqali kirish

1. Google Cloud → Credentials → OAuth client, turi **Web application**.
2. Redirect URI: `https://yolla-api.oymoysklad.com/auth/v1/callback`
3. Dokploy: `GOOGLE_ENABLED=true`, `GOOGLE_CLIENT_ID`, `GOOGLE_SECRET` → **Deploy**.
4. Auth ruxsat ro‘yxatida `io.jobzone.jobzone://login-callback` bo‘lsin, aks holda ilovaga qaytmaydi.

Tekshirish: kirish sahifasi qayta ochilganda tugma o‘zi paydo bo‘ladi, ilovani yangilash shart emas.

## 3. Telegram Gateway (kirish kodi)

1. [gateway.telegram.org](https://gateway.telegram.org) da hisob va balans. Bu bot tokeni **emas**.
2. Token: admin → Integratsiyalar yoki `TELEGRAM_GATEWAY_TOKEN`.
3. Yangi HTTP hook: `GOTRUE_HOOK_SEND_SMS_ENABLED`, `GOTRUE_HOOK_SEND_SMS_URI`, `GOTRUE_HOOK_SEND_SMS_SECRETS`. Shu sirni funksiyaga `SEND_SMS_HOOK_SECRET` sifatida ham bering.
4. Eski `pg_net` hook bilan birga ishlatmang.
5. Kod uzunligi 6 raqam, qayta yuborish oralig‘i kamida 60 soniya.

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
