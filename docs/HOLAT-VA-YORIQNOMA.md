# Yolla — holat, SEO, AI va yo'riqnoma (2026-yil dekabr)

Bu hujjat uchta savolga javob beradi:

1. Kod tomonidan nima tugadi, sizning qo'lingizda nima qoldi?
2. SEO qay holatda, nechta sahifa qidiruvga mos?
3. Loyihadagi AI (va men — Claude agent) nima qila oladi, keyin nima qildirish kerak?

Oxirida qadamma-qadam yo'riqnoma bor.

---

## 1. Holat

### Kod tomonidan tugagan (100%)

- **Mobil ilova (Flutter):** ishchi va ish beruvchi uchun to'liq.
  - Xaritaga asoslangan bosh sahifa, "Siz uchun" lentasi, masofa va radius.
  - Chat, saqlangan qidiruvlar va ogohlantirishlar.
  - Rezyume, arizalar, vakansiya joylash, nomzodlar.
  - Telegram kanallar ekrani.
- **Web (Next.js):**
  - Ochiq marketplace: mehmon hamma narsani to'ldiradi, kirish faqat oxirgi qadamda.
  - Ish beruvchi kabineti va admin panel.
  - SEO sahifalari (2-bo'lim).
- **Backend (Supabase):**
  - 0001–0110 migratsiyalar, RLS va xavfsizlik testlari (CI'da bo'sh Postgres'ga qo'llanadi).
  - 22 ta edge function.
  - Telegram OTP, email kanali, bildirishnomalar quvuri.
- **Vakansiya joylash bepul** (0100). To'lov kodi saqlangan, lekin o'chiq.
- **Lokalizatsiya:** uz/ru/en. Kasb va joy nomlari ham o'quvchi tilida, masalan "Работа в Ташкенте" yoki "Jobs in Bukhara".

- **Eʼlon importi (agent)** (0110): platforma admin koʻrsatgan Telegram kanallar, RSS va saytlardan eʼlonlarni oʻzi yigʻadi, vakansiyaga aylantiradi va darhol chiqaradi. Odam ishtiroki kerak emas. Batafsil: 3.3-boʻlim.
- **Ish beruvchi boti** (0113): ish beruvchi botga vakansiyani oddiy xabar qilib yozadi, AI uni eʼlonga aylantiradi, ish beruvchi bir bosishda chiqaradi. Batafsil: 3.4-boʻlim.

### Sizning tomoningizda qolgan ishlar (kod emas, operatsiya)

| # | Ish | Qayerda |
|---|-----|---------|
| 1 | Migratsiyalar (0111 gacha): `main`ga merge, keyin Dokploy'da **supabase** stekini Deploy qilish | `docs/self-hosting.md` |
| 2 | Secret'lar: `EDGE_SHARED_SECRET`, `TELEGRAM_GATEWAY_TOKEN`, `SEND_SMS_HOOK_SECRET`, `RESEND_API_KEY` + `EMAIL_FROM` (Dokploy → supabase → Environment); Claude API kaliti va Telegram bot tokeni — admin panel → *Integratsiyalar* | Dokploy / admin panel |
| 3 | Edge function'larni deploy qilish, Phone auth + Send-SMS hook | Supabase dashboard, checklist §2–4 |
| 4 | Cron: avval `publish_due_jobs`, keyin `saved-search-alerts` (deploy oʻzi qoʻyadi); eʼlon importi croni migratsiyaning ichida | `docs/self-hosting.md` |
| 5 | Vercel env'lar | Vercel → Settings → Environment Variables |
| 6 | Tekshiruv: `scripts/smoke-test.sh` | terminal |
| 7 | Do'konlar: Google Play / App Store (matnlar `docs/store/` da tayyor) | Play Console, App Store Connect |
| 8 | Firebase push uchun jonli loyiha fayllari | Firebase console |
| 9 | Agora qo'ng'iroqlar uchun hisob | Agora console |
| 10 | To'lov (ixtiyoriy, hozir o'chiq): Payme/Click/Rahmat merchant shartnomalari | `docs/payments-setup.md` |

5-qatordagi Vercel env'lar:

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_SITE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`, `NEXT_PUBLIC_YANDEX_VERIFICATION`
- `GLM_API_KEY` (ixtiyoriy)

---

## 2. SEO

### Qisqa javob

**Texnik SEO kod tomonidan to'liq qilingan.** Lekin hech bir sayt "100% SEO" emas. Trafikning qolgan qismi uchta narsaga bog'liq:

- saytdagi haqiqiy vakansiyalar soni;
- Search Console va Yandex Webmaster'ga ulanish;
- tashqi havolalar va vaqt.

Bular kod emas, quyidagi yo'riqnomada bor.

### Qilingan texnik SEO

- **Har sahifada:** `<title>`, meta description, canonical, 3 tilga `hreflang` (uz/ru/en + x-default).
- **Ijtimoiy tarmoq ko'rinishi:** Open Graph + Twitter kartasi; har sahifada 1200×630 rasm.
- **`sitemap.xml`:**
  - faqat kontenti bor sahifalar kiradi;
  - har bir URL 3 tilda alternativlari bilan;
  - bo'sh sahifalar `noindex`.
- **`robots.txt`:**
  - kabinet, admin va API yopiq;
  - AI qidiruv botlari (ChatGPT, Claude, Perplexity, Google-Extended, Yandex…) ochiq;
  - `llms.txt` va `llms-full.txt` ham bor.
- **Strukturali ma'lumot (JSON-LD):**
  - `JobPosting` (Google for Jobs): maosh, ish turi, manzil, viloyat, kompaniya, `directApply`, `identifier`, `validThrough`;
  - `BreadcrumbList`, `FAQPage`, `CollectionPage` / `ItemList`, `Organization`, `WebSite`.
- **Til:** kasb va joy nomlari har tilda o'z so'zi bilan yoziladi ("Водители: вакансии в Ташкенте"). Ruscha qidiruvga bu katta yordam.
- **Saqlash:** sahifalar statik yoki ISR, tez yuklanadi. Lighthouse va a11y tekshiruvlari oldin o'tkazilgan.

### Nechta sahifa qidiruvga mos

Har bir sahifa 3 tilda chiqadi (uz/ru/en).

| Sahifa turi | Nechta | 3 tilda |
|---|---|---|
| Statik: bosh sahifa, /jobs, /companies, /explore, /telegram, /privacy, /terms | 7 | **21** |
| Kasb sahifalari `/ish/[kasb]` (masalan haydovchi, quruvchi) | 22 gacha | **66 gacha** |
| Viloyat sahifalari `/hudud/[viloyat]` | 14 gacha | **42 gacha** |
| Kasb × shahar `/ish/[kasb]/[shahar]` | ochiq vakansiyasi bor har juftlik | o'sadi |
| Toʻplam sahifalari `/toplam/[toʻplam]` (tajribasiz, yarim stavka, vahta…) | 8 gacha | **24 gacha** |
| Toʻplam × viloyat `/toplam/[toʻplam]/[viloyat]` | kamida 3 vakansiyasi bor juftlik (112 gacha) | **336 gacha** |
| Kasb sahifalari `/kasb/[kasb]` (kassir, haydovchi, oshpaz…) | 31 gacha | **93 gacha** |
| Kasb × viloyat `/kasb/[kasb]/[viloyat]` | kamida 3 vakansiyasi bor juftlik (434 gacha) | **1 302 gacha** |
| Vakansiya sahifasi `/jobs/[id]` | har ochiq vakansiya | ×3 |
| Kompaniya sahifasi `/companies/[id]` | tavsifi yoki vakansiyasi borlari | ×3 |

**Hisob:**

- Bazada ish bo'lmasa: 21 ta statik sahifa.
- Har bir kasb va viloyat to'lganda: ~130 ta doimiy SEO sahifa.
- Bularga har vakansiya uchun 3 ta va har shahar-kasb juftligi uchun 3 ta sahifa qo'shiladi.
- **Masalan:** 300 vakansiya, 40 kompaniya va 60 kasb-shahar juftligida ~1 300 indekslanadigan URL bo'ladi.

**Muhim:** bo'sh kasb yoki shahar sahifasi ataylab sitemap'ga kirmaydi va `noindex` bo'ladi. Google "yupqa kontent" uchun jarima bermasligi uchun shunday. Demak SEO trafik **vakansiya soni bilan birga o'sadi**.

### Kod tomonida qolgan kichik ishlar (ixtiyoriy)

- **IndexNow — qilindi.** Vakansiya ochilgan zahoti uning 3 tildagi sahifasi Yandex va Bing'ga yuboriladi. Buning uchun bitta kalit kerak (pastdagi 5a-qadam).
- **`/companies` roʻyxati — qilindi.** Sahifada `CollectionPage` + `ItemList` JSON-LD bor. Unga faqat indekslanadigan kompaniyalar kiradi (ochiq vakansiyasi yoki oʻzi haqida matni borlar). Breadcrumb ham qoʻshildi.
- **Open Graph rasmi — qilindi.** Archivo shriftida kirill harflar yoʻq. Endi rasmlarga Manrope ham yuklanadi: lotin va oʻzbekcha matn Archivo'da, kirill matn Manrope'da chiqadi.

---

## 3. AI va agent

### 3.1 Mahsulot ichidagi AI (hozir mavjud)

| Funksiya | Qayerda | Nima qiladi | Nima kerak |
|---|---|---|---|
| `generate-job-content` (draft) | mobil, ish beruvchi | Vakansiya matnini yozadi: tavsif, vazifalar, talablar, imtiyozlar (uz/ru/en) | `ANTHROPIC_API_KEY`. Yo'q bo'lsa shablon ishlaydi. |
| `generate-job-content` (rank) | mobil, ish beruvchi | Nomzodlarni ko'nikma mosligi bo'yicha saralaydi (qoidaga asoslangan, AI emas) | hech narsa |
| `parse-resume` | mobil, ishchi | PDF yoki rasmdagi rezyumeni o'qib, profilni avtomatik to'ldiradi | `ANTHROPIC_API_KEY`. Yo'q bo'lsa qo'lda kiritiladi. |
| `resume-agent` | sayt, ishchi | Rezyumeni savol-javob bilan yoki yuklangan fayldan Yolla uslubida yozadi (0154) | `ANTHROPIC_API_KEY`. Yoʻq boʻlsa oddiy anketa ochiladi. |
| Rezyume "O'zim haqimda" yordamchisi | web, rezyume ustasi | Bir necha eslatmadan qisqa tanishtiruv matnini yozadi | `GLM_API_KEY` (Z.ai). Yo'q bo'lsa shablon. |
| Web "AI bilan to'ldirish" (vakansiya formasi) | web | Eslatmalardan vakansiya matni, maosh va ish turini taklif qiladi | `GLM_API_KEY` (Z.ai). Yo'q bo'lsa shablon. |
| Moslik algoritmi (`recommended_jobs` / `recommended_candidates`) | ikkala ilova | Rezyume ↔ vakansiya ball tizimi | hech narsa (SQL) |

**E'tibor bering:**

1. Edge function'lar joriy Opus modelida ishlaydi (`CLAUDE_MODEL`, `supabase/functions/_shared/claude.ts`). Javob JSON sxema boʻyicha keladi (structured outputs). Model soʻrovni rad etsa, API uni Anthropic tavsiya qilgan zaxira modelda qayta bajaradi (server-side fallbacks, beta). Baribir rad etilsa yoki xato boʻlsa, shablon yoki qoidaga asoslangan javob qaytadi, foydalanuvchi boshi berk koʻchaga kirmaydi. Effort: vakansiya matni va moslik `low` (tez), rezyume oʻqish `medium`. Kalitni qoʻygach bir necha haqiqiy soʻrov bilan sifat va tezlikni tekshiring; kerak boʻlsa darajani oʻzgartiraman.
2. Web AI (vakansiya va "O'zim haqimda") hozir GLM'da, mobil esa Claude'da. Bitta provayderga birlashtirish mumkin, bu sizning qaroringiz.

### 3.2 Keyin AI'ga qilish mumkin bo'lgan ishlar

Qiymati bo'yicha tartiblangan:

1. **SEO matnlari:** 22 ta kasb sahifasining har biriga oʻz matni yozildi (uz/ru/en): ish nima, odatiy lavozimlar, arizada nima koʻrsatish kerak. U meta description ham boʻladi (`webapp/src/lib/trade-guides.ts`). 14 ta viloyat sahifasida ham oʻz matni bor: markaz, asosiy tarmoqlar, yirik shaharlar (`webapp/src/lib/region-guides.ts`).
2. **Moderatsiya — qilindi (AI'siz, qoidalar bilan).** Vakansiya ochilganda yoki tahrirlanganda baza uni tekshiradi: nomzoddan oldindan pul soʻrash, kafolatli "chet elda ish", kripto yoki tarmoq marketingi, pasportni ushlab qolish, "oson pul", haddan tashqari baland maosh (oʻzbekcha lotin/kirill, ruscha, inglizcha). Belgi topilsa, admin panelning "Shikoyatlar" boʻlimiga "Avtomatik tekshiruv" shikoyati tushadi. Vakansiya bloklanmaydi, qarorni moderator qiladi (`0106_job_scam_flags`). Keyinchalik shu joyga AI tekshiruvini ham qoʻshish mumkin.
3. **Telegram post matni:** kanalga ketadigan vakansiya qisqa va o'qiladigan bo'lsin.
4. **Ovozli vakansiya:** ish beruvchi ovoz yozadi, AI uni formaga aylantiradi. Ko'k yoqali ish beruvchilar uchun qulay.
5. **Ishchi uchun chat-yordamchi:** "Chilonzorda kechki smena qidiryapman" kabi so'rovni filtrga aylantiradi.

### 3.3 Eʼlon importi (agent) — qilindi

**Nima qiladi.** Admin panelda *Eʼlon importi* boʻlimiga manba qoʻshasiz:

- **Telegram kanal** (`@kanal_nomi` yoki `t.me/...` havolasi). Kanalning ochiq sahifasi (`t.me/s/kanal`) oʻqiladi, botni kanalga qoʻshish shart emas. Faqat ochiq kanallar ishlaydi.
- **RSS lenta**: saytning RSS/Atom manzili.
- **Sayt sahifasi**: vakansiyalar roʻyxati turgan sahifa. Har vakansiya oʻz sahifasiga havola bilan olinadi. Saytning `robots.txt` qoidasi hurmat qilinadi.

Har manba oʻz oraligʻida (standart: 30 daqiqa, eng kami 5) oʻqiladi. Kanal bir oʻqishdan ikkinchisigacha bir sahifadan (20 post) koʻp yozgan boʻlsa, oldingi sahifalar ham oʻqiladi. Yangi post Claude'ga beriladi va u qaytaradi:

- bu vakansiyami yoki yoʻqmi (rezyume, reklama, kurs, yangilik chiqarib tashlanadi);
- lavozim, ish beruvchi, viloyat, soha, maosh (raqam bilan), tavsif, talablar;
- ish beruvchining telefoni va Telegram'i.

Bir postda bir nechta vakansiya boʻlsa, har biri alohida chiqadi. Takrorlar ikki bosqichda tashlanadi:

- bir xil matn boshqa kanaldan kelsa, qayta oʻqilmaydi;
- bir xil vakansiya 30 kun ichida yana kelsa, yangisi yaratilmaydi. Kanallar bir-birining eʼlonini oʻz sarlavhasi bilan qayta joylaydi, shuning uchun vakansiya **telefon raqami + lavozim** boʻyicha taniladi (telefon boʻlmasa: Telegram aloqasi + lavozim; ikkalasi ham boʻlmasa: ish beruvchi + lavozim + eʼlon sahifasi).

**Qayerga tushadi.** Vakansiya oddiy vakansiya kabi `jobs` jadvaliga yoziladi va darhol hamma joyda koʻrinadi:

- ikkala ilovada, kategoriya va xaritada;
- Telegram kanallaringizda (soha va viloyat kanali; asosiy kanalga soatlik jamlanma);
- saqlangan qidiruv bildirishnomalarida;
- Google/Yandex'ga yuboriladi.

- Ish beruvchi nomi postda boʻlsa, oʻsha nomda egasiz kompaniya ochiladi: "OOO «Korzinka»" va "Korzinka" bitta boʻladi. Nomi boʻlmasa, manba nomi ishlatiladi (kanal nomi kanalning oʻz sahifasidan olinadi).
- Import qilingan vakansiyaga **ilova yoki sayt orqali ariza yuborilmaydi**. Ish beruvchining Telegram manzili yoki telefoni berilgan boʻlsa, bevosita bogʻlanish tugmalari chiqadi. Manba nomi oddiy matn sifatida koʻrsatiladi.
- Hech kim oʻz vakansiyasini "import qilingan" qilib koʻrsata olmaydi: bu maydonlarni faqat import funksiyasi yozadi.

**Odam qachon kerak boʻladi.** Faqat ikki holatda vakansiya admin paneldagi *Tasdiq kutayotgan vakansiyalar* roʻyxatida kutadi (*Chiqarish* yoki *Rad etish*):

- eʼlonda firibgarlik belgisi bor (0106: oldindan toʻlov, pasportni olib qolish, chet elda kafolatli ish, kripto/MLM, aql bovar qilmaydigan maosh). Bunday eʼlon hech qachon oʻzi chiqmaydi;
- manba *Tekshiruvga qoʻyish* bilan belgilangan (ishonchsiz manba uchun).

**Qanday ishlaydi (texnik).** Cron `job-import` funksiyasini har 2 daqiqada chaqiradi (migratsiyaning oʻzida, `kick_job_import()`). Edge funksiya 60 soniyada toʻxtatiladi, shuning uchun har bir ishga tushish qisqa: muddati kelgan manbalarni oʻqiydi (bir vaqtda 8 ta), navbatdagi postlarni 8 ta oʻquvchi parallel oʻqiydi va 50 soniyada tugatadi. Ulgurmagan post navbatda qoladi va keyingi ishga tushishda oʻqiladi. Bir manba yoki bir post ikki marta oʻqilmaydi (`claim_import_sources`, `claim_import_posts`). Claude API rad etsa (kalit notoʻgʻri, limit, ortiqcha yuk), postlar oʻqilmagan holda qoladi va keyinroq qayta uriniladi.

**Ishga tushirish uchun kerak:**

1. PR'ni `main`ga merge qilish, Dokploy'da **supabase** stekini, keyin **web**'ni Deploy qilish. Migratsiya (0110), funksiya va cron shu bilan oʻrnatiladi.
2. Claude API kaliti: admin panel → *Integratsiyalar* (0111). Kalit saqlanishidan oldin tekshiriladi, deploy kerak emas. Usiz postlar yigʻiladi, lekin oʻqilmaydi.
3. Admin panel → *Eʼlon importi* → *Manbalar qoʻshish*: kanallar va havolalar roʻyxatini har qatorga bittadan qoʻyib, *Hammasini qoʻshish*.

**Xarajat va tezlik.** Har bir yangi post bitta Claude soʻrovi (`effort: low`). Bitta ishga tushish taxminan 30–60 post oʻqiydi, ya'ni kuniga 20 mingdan ortiq post sigʻadi. Bir vaqtdagi oʻquvchilar soni `JOB_IMPORT_CONCURRENCY` (standart 8, eng koʻpi 16). Birinchi kunlarda Anthropic Console'da sarfni kuzatib boring.

**Siz hal qiladigan narsa (yuridik):** qaysi manbadan eʼlon olish mumkinligi. Faqat eʼlonlarini olishga ruxsat bor yoki eʼlonlari ochiq boʻlgan manbalarni qoʻshing. Asl eʼlon havolasi moderatorlar uchun saqlanadi. hh.uz kabi saytlarning foydalanish shartlari koʻpincha avtomatik yigʻishni taqiqlaydi.

**Hali yoʻq:** Instagram'ga avtomatik joylash. U Meta biznes hisobi, Facebook ilovasi va Meta'ning ruxsat tekshiruvini talab qiladi. Shular tayyor boʻlgach, kodni qoʻshaman.

### 3.4 Ish beruvchi boti — qilindi

**Nima qiladi.** Ish beruvchi Yolla botiga vakansiyani oʻz soʻzlari bilan yozadi: *«Chilonzordagi supermarketga kassir kerak, 5/2, maosh 4–5 mln, tel 90 123 45 67»*. Bot uni AI bilan oʻqib, eʼlon qoralamasini koʻrsatadi: lavozim, maosh, joy, ish turi, telefon, tavsif.

- **Tuzatish:** 30 daqiqa ichida yana yozilgan xabar shu qoralamani tuzatadi (*«maosh 6 mln»*, *«Yunusobodda»*).
- **Yetishmasa:** maosh, ish joyi yoki soha boʻlmasa, bot nima yetishmayotganini aytadi va yozishni soʻraydi.
- **Eʼlon qilish:** chat ish beruvchining akkauntiga ulangan va kompaniyasi bor boʻlsa, **«Eʼlon qilish»** tugmasi chiqadi. Bosilsa, vakansiya kompaniya nomidan ochiladi va hamma joyda koʻrinadi (sayt, ilovalar, Telegram kanallari). Bloklangan kompaniya va pullik eʼlon qoidasi saytdagidek ishlaydi.
- **Akkaunt yoʻq boʻlsa:** «Saytda eʼlon qilish» tugmasi saytdagi eʼlon formasini toʻldirilgan holda ochadi, kirish faqat oxirgi qadamda soʻraladi.
- **Chatni ulash:** ilovadagi Telegram ulash (`/start <kod>`) yoki botda **/ulash** — foydalanuvchi oʻz raqamini tugma orqali ulashadi; shu raqam bilan tasdiqlangan Yolla akkaunti boʻlsa, chat unga ulanadi.
- **Til:** Telegram'i ruscha boʻlsa ruscha, aks holda oʻzbekcha.
- **Cheklov:** bitta chat soatiga 30 ta xabargacha (har biri bitta Claude soʻrovi).

**Hali yoʻq:** ovozli xabar. Buning uchun nutqni matnga oʻgiruvchi xizmat kaliti kerak (Yandex SpeechKit, Google yoki ElevenLabs).

**Ishga tushirish:** merge, Dokploy'da **supabase** stekini deploy qilish (0113 migratsiyasi va funksiya). Bot tokeni va Claude kaliti admin → *Integratsiyalar*'da boʻlsa, boshqa hech narsa kerak emas: bot menyusi (/start, /ulash, /help) webhook bilan birga oʻzi yoziladi.

### 3.5 Men (Claude Code agent) nima qila olaman

**Qila olaman:**

- Kod yozish, o'zgartirish va testlash: Flutter, Next.js, SQL migratsiyalar, edge function'lar.
- Tekshiruvlarni o'zim ishga tushirish: web typecheck/lint/test/build, bo'sh Postgres'da DB testlari, `dart format`.
- Draft PR ochish va CI natijasini kuzatish.
- Audit: xavfsizlik, SEO, a11y, responsive. Sahifalarni brauzerda ochib skrinshot bilan tekshirish.
- Hujjat, do'kon matnlari va go-live yo'riqnomalarini yozish.

**Qila olmayman (siz qilasiz):**

- PR'ni merge qilish.
- Haqiqiy bazaga `db push`, Vercel yoki Supabase sozlamalari, secret'lar.
- Do'konga yuborish, to'lov shartnomalari, yuridik qarorlar.
- Flutter testlarini lokal ishga tushirish (bu muhitda Flutter SDK yo'q, ularni CI tekshiradi).

**Menga qanday vazifa berish yaxshi:** bitta aniq maqsad, masalan "IndexNow qo'sh" yoki "SEO kirish matnlarini AI bilan yoz". Men uni bitta toza PR qilib beraman.

---

## 4. Yo'riqnoma: ishga tushirishdan keyin SEO

### 1-hafta: ulash

1. PR #368 ni merge qiling. Vercel o'zi deploy qiladi.
2. Vercel'da `NEXT_PUBLIC_SITE_URL=https://www.yollla.uz` qo'ying (yoki haqiqiy domen).
3. **Google Search Console:**
   1. https://search.google.com/search-console → "Add property" → domen.
   2. "HTML tag" usulini tanlang, `content="..."` qiymatini nusxalang.
   3. Vercel → `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` → Redeploy → "Verify".
   4. Sitemaps → `sitemap.xml` yuboring.
4. **Yandex Webmaster:**
   1. https://webmaster.yandex.com → sayt qo'shing.
   2. `webapp/public/yandex_0296a44708e47532.html` fayli allaqachon bor. U sizning hisobingizniki bo'lsa, tasdiq o'zi o'tadi; aks holda meta-teg qiymatini `NEXT_PUBLIC_YANDEX_VERIFICATION` ga qo'ying.
   3. "Sitemap files" → `https://<domen>/sitemap.xml`.
   4. "Region" → O'zbekiston.
5. **Bing Webmaster Tools:** Search Console'dan import qiling (bir tugma).
5a. **IndexNow kaliti** (Yandex va Bing yangi vakansiyani bir necha daqiqada ko'radi):
   1. Istalgan kalit yarating, masalan `uuidgen` buyrug'i bilan.
   2. O'sha qiymatni ikki joyga qo'ying:
      - Supabase: `supabase secrets set INDEXNOW_KEY=...`;
      - Vercel: `INDEXNOW_KEY` env → Redeploy.
   3. `https://<domen>/indexnow-key.txt` aynan kalitni ko'rsatishi kerak.

5b. **Google Indexing API** (yangi vakansiya Google'da bir necha daqiqada koʻrinadi; Google IndexNow'ni qabul qilmaydi, lekin vakansiya sahifalari uchun shu API bor):
   1. Google Cloud → "Web Search Indexing API"ni yoqing → service account yarating → JSON kalit yuklab oling.
   2. Search Console → Settings → Users and permissions → service account e-mailini **Owner** qilib qoʻshing.
   3. `supabase secrets set GOOGLE_INDEXING_SERVICE_ACCOUNT="$(cat key.json)"`.
   4. Kunlik limit standart 200 ta soʻrov: shuning uchun faqat uz va ru sahifalar yuboriladi (`GOOGLE_INDEXING_LOCALES`). Vakansiyalar koʻpaysa, Google Cloud'da limitni oshirishni soʻrang.

### 1-oy: kontent

6. **Vakansiyalar — eng muhim omil.** Admin panel → "Vakansiya taklif havolasi" (`/admin/invite`) bilan ish beruvchilarga tayyor forma yuboring. Har yangi vakansiya qo'shimcha 3 ta sahifa beradi, kasb va shahar sahifalarini ham "ochadi".
7. Har vakansiya Telegram kanallarga avtomatik ketadi; Telegram'dan kelgan havolalar ham signal.
8. Search Console → "Enhancements" → "Job postings" bo'limida xato bo'lmasligi kerak.
   - Xato bo'lsa skrinshot yuboring, men tuzataman.
   - Bitta sahifani tekshirish: https://search.google.com/test/rich-results ga vakansiya URL'ini qo'ying.

### Har oy: o'lchash

9. Search Console → Performance: qaysi so'rovlar va sahifalar ko'rsatilyapti, CTR qanday.
10. Ko'rsatish ko'p, lekin bosish kam bo'lgan sahifa topilsa, menga ayting. Title va description'ni o'sha so'rovga moslab beraman.
11. Tashqi havolalar: hamkor kompaniyalar sayti, ish yarmarkalari, OAV, `hh.uz` / `olx.uz` profillaridan saytga havola.

### Menga beriladigan keyingi vazifalar (tavsiya tartibi)

1. Web AI'ni (hozir GLM) bitta provayderga o'tkazish, qaroringizga ko'ra.
2. Moderatsiyaga AI tekshiruvi (kalit qoʻyilgach): qoidalar ushlamaydigan firibgarlik matnlari uchun.
3. Eʼlon importi ishga tushgach: haqiqiy postlar boʻyicha sifatni tekshirish va kerak boʻlsa koʻrsatmani (prompt) sozlash.
4. Instagram'ga avtomatik joylash (Meta biznes hisobi tayyor boʻlgach).
