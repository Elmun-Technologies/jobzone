# Sizdan kerak bo‘lgan sozlamalar

Quyidagilar server, Apple va Google kabinetlarida qilinadi. Kalitlarni yozishmalarga, GitHub’ga yoki ilova kodiga qo‘ymang: faqat Dokploy → Environment yoki admin panelga.

## 0. Bajarilgan (2026-12-23)

- **Zaxira nusxa:** Cloudflare R2, har kuni 22:00 UTC, oxirgi 7 tasi saqlanadi.
- **Backend Deploy:** 0128–0150 migratsiyalari serverda qo‘llandi (0132 #436 da tuzatildi).
- **Sayt:** #435 dan keyin yana yig‘iladi va yangilangan.
- **Google va Telegram:** pastdagi 2- va 3-bo‘limga qarang.

## 1. Apple orqali kirish

Apple’ni Google’dan **oldin yoki u bilan birga** yoqing: App Store’da Google bo‘lsa, Apple ham bo‘lishi shart.

1. Apple Developer → Identifiers → `io.jobzone.jobzone` → **Sign in with Apple** ni yoqing.
2. Auth serverda `GOTRUE_EXTERNAL_APPLE_ENABLED=true` va `GOTRUE_EXTERNAL_APPLE_CLIENT_ID=io.jobzone.jobzone`.
3. Android va veb uchun qo‘shimcha: Services ID (client ID ro‘yxatiga vergul bilan qo‘shiladi) va `.p8` kalitdan yasalgan `GOTRUE_EXTERNAL_APPLE_SECRET`. iPhone’dagi kirishga bu sir kerak emas.

⚠️ `docs/self-hosting.md` jadvalida Apple yo‘q, compose fayli esa repoda emas. O‘zgaruvchilar `auth` servisiga yetib borishini Dokploy’da tekshiring.

## 2. Google orqali kirish

✅ Yoqilgan: client “Yolla” (`jobzone-49b5c` loyihasi, holati **In production**), redirect `https://yolla-api.oymoysklad.com/auth/v1/callback`, kalitlar Dokploy’da. Google sahifasi simulyatorda ochildi. Oxirigacha kirish hisob egasi tomonidan tasdiqlanishi kerak.

⚠️ Eski Supabase loyihasida (`nzxdnsxwxrstcrumwzwu`) haqiqiy foydalanuvchilar bor. Uni sinov uchun ishlatmang va o‘chirmang.

## 3. Telegram Gateway (kirish kodi)

✅ Token serverga kiritilgan, kodni bazadagi `send_sms_telegram` funksiyasi yuboradi. Haqiqiy raqamda kod kelishi tasdiqlanishi kerak.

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
