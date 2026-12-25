// Versioned public copy. Legal review and operator details are tracked in
// docs/trust-review.md. A revision date is not proof of acceptance.
export interface LegalSection {
  id: string;
  title: string;
  paragraphs: string[];
}
export interface LegalDocument {
  title: string;
  effectiveDate: string;
  intro: string;
  sections: LegalSection[];
  contactLead: string;
  contactEmail: string;
}
export type LegalLocale = "uz" | "ru" | "en";
export const LEGAL_EFFECTIVE_DATE = "2026-12-21";
export const SUPPORT_EMAIL = "support@yollla.uz";

const privacyUz: LegalDocument = {
  title: "Maxfiylik siyosati",
  effectiveDate: LEGAL_EFFECTIVE_DATE,
  intro:
    "Yolla saytida va ilovasida qaysi ma’lumotlardan foydalanamiz, kimlar ularni ko‘radi va tanlovlaringizni qanday o‘zgartirasiz?",
  sections: [
    {
      id: "collect",
      title: "1. Hisob va xizmatlar",
      paragraphs: [
        "Kirish uchun telefon raqami, email yoki tanlagan kirish xizmatingizdan olingan hisob identifikatori ishlatiladi. Profil, tajriba, ko‘nikmalar, maosh istagi, rezyume, saqlangan ishlar va qidiruvlar xizmatni ko‘rsatish va tavsiyalar uchun kerak.",
        "So‘ragan xizmatingizni bajarish, xavfsizlikni ta’minlash va qonuniy majburiyatlar uchun zarur ma’lumotlarga ishlov beramiz. Ixtiyoriy funksiyalar alohida tanlanadi. Hisob uchun berilgan rozilik reklama roziligi hisoblanmaydi.",
      ],
    },
    {
      id: "visibility",
      title: "2. Ish beruvchiga nima ko‘rinadi?",
      paragraphs: [
        "Ish takliflarini yoqsangiz, mos vakansiyasi bor ish beruvchiga ismingiz, suratingiz, kasbingiz, shahringiz, istagan ish hududingiz, mavjudligingiz va moslik sabablari ko‘rinishi mumkin. Yangi profillar uchun takliflar o‘chiq. Avvalgi tanlovingizni saytda hisob sozlamalarida yoki ilovada profilingizda tekshiring.",
        "Ariza yuborsangiz, ish beruvchi arizangiz, javoblaringiz va taqdim etgan rezyumengizni ko‘rishi mumkin. Matn yoki faylga kiritgan aloqa ma’lumotingiz ham ko‘rinadi. Suhbatdoshlar xabarlaringizni, boshqa foydalanuvchilar esa ochiq sharh va muallif ismini ko‘rishi mumkin.",
      ],
    },
    {
      id: "location",
      title: "3. Hudud va uy manzili",
      paragraphs: [
        "Ruxsat bersangiz, hudud qurilmada aniqlanadi. Tavsiyalar uchun koordinatalar 0,01 darajagacha yaxlitlanadi. Avtomatik hudud brauzerda 30 daqiqagacha, ilovada xotirada saqlanadi. Qo‘lda tanlangan hudud brauzerda 180 kungacha saqlanadi. Qurilma ruxsatini bekor qilishingiz yoki boshqa hududni tanlashingiz mumkin.",
        "Masofani hisoblash uchun alohida saqlagan uy nuqtangiz qurilmada, yaxlitlangan nusxasi esa profilingizda saqlanishi mumkin. Faqat alohida ruxsat bilan faol arizangizni ko‘rayotgan ish beruvchiga taxminiy hudud ko‘rsatiladi. Bu sozlama avvalgi faol arizalarga ham tegishli. Uni o‘chirishingiz yoki uy nuqtasini olib tashlashingiz mumkin.",
        "Yandex’da yo‘nalishni ochsangiz, unga taxminiy boshlang‘ich nuqta va ish joyi koordinatalari uzatiladi.",
      ],
    },
    {
      id: "recommendations",
      title: "4. Tavsiyalar va sun’iy intellekt",
      paragraphs: [
        "Ishlar hudud, qiziqish, e’lon sanasi va reklama ustuvorligi bo‘yicha saralanishi mumkin. Nomzodlar tavsiyasida kasb, tajriba, ko‘nikma va hudud hisobga olinadi. Ball ishga qabul qilish qarori emas. Natijani inson tekshirishini so‘rashingiz mumkin.",
        "AI funksiyasini tanlasangiz, rezyume fayli (PDF yoki surat) yoki suhbat javoblari Anthropic xizmatiga, matn yaratish uchun qaydlaringiz Z.ai xizmatiga yuborilishi mumkin. Suhbat yozuvi va bahosi ariza bilan saqlanishi mumkin. Rezyumeni qo‘lda to‘ldirish mumkin. Keraksiz tibbiy, pasport yoki bank ma’lumotlarini kiritmang. Ilovada ishga moslikni baholash yoki vakansiya matnini tuzish uchun lavozim, ko‘nikmalar va e’lon mazmuni Anthropic’ga yuborilishi mumkin.",
      ],
    },
    {
      id: "companies",
      title: "5. Kompaniyalar va e’lonlar",
      paragraphs: [
        "Kompaniya profili va e’lonlar saytda, ilovada va Telegram kanallarida ochiq bo‘lishi mumkin. Ba’zi yozuvlar ochiq manbalardan olinadi. Kompaniya vakolatini tasdiqlash uchun yuborilgan ma’lumotlarni menejerlar tekshiradi. Tuzatish yoki olib tashlash uchun sahifa havolasi bilan murojaat qiling.",
      ],
    },
    {
      id: "processors",
      title: "6. Ma’lumot oluvchilar",
      paragraphs: [
        "Yolla o‘z serveridagi Supabase orqali hisoblar, fayllar va yozuvlarni boshqaradi. Tanlangan xizmatga qarab Google yoki Apple kirishni, Telegram kod va xabarlarni, Firebase push xabarlarini, Resend emailni, Yandex yoki OpenStreetMap xaritani ta’minlaydi. To‘lov xizmatiga buyurtma raqami, summasi va to‘lov holati berilishi mumkin.",
        "Xizmat yetkazib beruvchilar IP manzili kabi tarmoq ma’lumotlarini olishi va ma’lumotlarni xorijda qayta ishlashi mumkin. Qaysi ma’lumotlar kimga va qayerga berilganini so‘rashingiz mumkin.",
        "Asosiy server Germaniyada, Contabo infratuzilmasida joylashgan.",
      ],
    },
    {
      id: "cookies",
      title: "7. Cookie va diagnostika",
      paragraphs: [
        "Kirish, til va sozlamalar uchun zarur cookie fayllari ishlatiladi. Saytdagi ixtiyoriy tahlil va brauzer xato hisobotlari rozilikdan keyin yoqiladi. Tanlov 365 kungacha saqlanadi. «Cookie sozlamalari» orqali uni o‘zgartiring.",
        "Saytga qayerdan kelinayotganini bilish uchun roziligingiz bilan tashrifni o‘zimiz anonim sanaymiz: havola berilgan sayt nomi, reklama belgisi, sahifa turi, qurilma turi va tashrif davomidagi amallar (e’lonni ochish, qo‘ng‘iroq tugmasini bosish, ariza yuborish). Ism, hisob, IP-manzil va qidiruv matni bu hisobga yozilmaydi. Shu tashrifda ro‘yxatdan o‘tsangiz, hisobingizda faqat qaysi manbadan kelganingiz (masalan, Telegram yoki Google) saqlanadi. Rozilik bermasangiz yoki brauzeringiz kuzatmaslikni so‘rasa, hech narsa yuborilmaydi.",
        "Sozlamaga qarab Vercel, Google Analytics, Yandex Metrica va PostHog ochiq sahifalardagi faollik yoki tezlikni o‘lchashi mumkin. Sentry brauzerda rozilik bilan, server va mobil ilovada esa sozlangan bo‘lsa, cheklangan texnik xato ma’lumotlarini olishi mumkin.",
      ],
    },
    {
      id: "retention",
      title: "8. Saqlash va o‘chirish",
      paragraphs: [
        "Ma’lumotlardan xizmat maqsadi va tegishli qonuniy asos amal qilgan davrda foydalanamiz. Hisobni o‘chirish profil, rezyume, arizalar va shaxsiy fayllarni o‘chirish jarayonini boshlaydi. Jarayon xato bilan tugasa, qayta urinib ko‘ring yoki bizga yozing.",
        "Kompaniya yozuvlari, qonun bo‘yicha zarur to‘lov hujjatlari, o‘chirish qaydi va zaxira nusxalari alohida muddatlarda saqlanishi mumkin. Email, Telegram yoki ish beruvchiga yetkazilgan nusxalar hisob bilan birga avtomatik o‘chmaydi.",
      ],
    },
    {
      id: "children",
      title: "9. Voyaga yetmaganlar",
      paragraphs: [
        "Yolla 16 yoshdan boshlab foydalanishga mo‘ljallangan. Voyaga yetmagan shaxsning ma’lumotlariga ishlov berish uchun ota-ona yoki qonuniy vakilning yozma roziligi kerak. Ma’lumot kiritishdan oldin biz bilan bog‘laning.",
      ],
    },
    {
      id: "rights",
      title: "10. Huquqlaringiz va murojaat",
      paragraphs: [
        "Profilingizni ko‘ring yoki tuzating. Ma’lumotlar nusxasi, manbasi, maqsadi, oluvchilari, saqlash muddati va huquqiy asosini so‘rashingiz mumkin. Rozilikni qaytarib olish, ishlov berishni vaqtincha to‘xtatish, tuzatish, o‘chirish yoki qarorga e’tiroz bildirish uchun bizga yozing. Vakolatli organga yoki sudga murojaat qilish huquqingiz saqlanadi.",
        "Hisobni o‘chirish uchun saytda hisobingizga kiring, sozlamalarda “Hisobni o‘chirish”ni tanlang va tasdiqlang. Kira olmasangiz, support@yollla.uz orqali murojaat qiling. Parol yoki SMS kod yubormang.",
      ],
    },
  ],
  contactLead:
    "Ma’lumotlaringiz yoki xizmat bo‘yicha savollar uchun bizga yozing. Parol yoki bir martalik kodni yubormang.",
  contactEmail: SUPPORT_EMAIL,
};

const privacyRu: LegalDocument = {
  title: "Политика конфиденциальности",
  effectiveDate: LEGAL_EFFECTIVE_DATE,
  intro:
    "Какие данные используются на сайте и в приложении Yolla, кто их видит и как изменить свои настройки?",
  sections: [
    {
      id: "collect",
      title: "1. Аккаунт и услуги",
      paragraphs: [
        "Для входа используются телефон, почта или идентификатор аккаунта выбранного сервиса. Профиль, опыт, навыки, желаемая зарплата, резюме, сохранённые вакансии и поиски нужны для работы сервиса и рекомендаций.",
        "Мы обрабатываем данные для выполнения вашего запроса, защиты сервиса и соблюдения закона. Дополнительные функции включаются отдельно. Регистрация не означает согласия на рекламу.",
      ],
    },
    {
      id: "visibility",
      title: "2. Что видит работодатель?",
      paragraphs: [
        "При включённых предложениях работодатель с подходящей вакансией может видеть имя, фото, профессию, город, желаемый район работы, доступность и причины совпадения. Для новых профилей предложения отключены. Проверьте прежний выбор в настройках аккаунта на сайте или в профиле приложения.",
        "При отклике работодатель может видеть анкету, ответы и предоставленное резюме, включая контакты в тексте и файлах. Собеседники видят ваши сообщения. Другие пользователи могут видеть публичный отзыв и имя автора.",
      ],
    },
    {
      id: "location",
      title: "3. Регион и дом",
      paragraphs: [
        "С разрешения регион определяется на устройстве. Для рекомендаций координаты округляются до 0,01 градуса. Автоматический выбор хранится в браузере до 30 минут, в приложении — в памяти. Ручной выбор хранится в браузере до 180 дней. Можно отозвать разрешение устройства или сменить регион.",
        "Сохранённая для расчёта расстояния точка дома может храниться на устройстве, округлённая копия — в профиле. Только с отдельного разрешения работодатель по активному отклику увидит примерный район. Выбор касается и ранее отправленных активных откликов. Доступ можно отключить или удалить точку.",
        "Если открыть маршрут в Яндексе, сервис получит приблизительную точку отправления и координаты места работы.",
      ],
    },
    {
      id: "recommendations",
      title: "4. Рекомендации и искусственный интеллект",
      paragraphs: [
        "Сортировка вакансий может учитывать регион, интересы, дату и платное продвижение. Рекомендации кандидатов учитывают профессию, опыт, навыки и регион. Балл не определяет решение о найме. Вы можете запросить проверку человеком.",
        "При выборе функций ИИ файл резюме (PDF или фото) или ответы интервью могут передаваться Anthropic, а заметки для генерации текста — Z.ai. Текст интервью и оценка могут храниться вместе с откликом. Резюме можно заполнить вручную. Не добавляйте лишние медицинские, паспортные или банковские сведения. Для оценки соответствия вакансии или составления её текста приложение может передать Anthropic должность, навыки и содержание вакансии.",
      ],
    },
    {
      id: "companies",
      title: "5. Компании и вакансии",
      paragraphs: [
        "Профили компаний и объявления могут публиковаться на сайте, в приложении и каналах Telegram. Часть сведений поступает из открытых источников. Менеджеры проверяют подтверждения полномочий представителя. Для исправления или удаления пришлите ссылку на страницу.",
      ],
    },
    {
      id: "processors",
      title: "6. Получатели данных",
      paragraphs: [
        "Yolla хранит аккаунты, файлы и записи в собственной системе Supabase. В зависимости от выбранной функции Google или Apple обеспечивают вход, Telegram доставляет коды и сообщения, Firebase — push, Resend — почту, Yandex или OpenStreetMap — карты. Платёжный сервис может получить номер заказа, сумму и статус платежа.",
        "Поставщики могут получать сетевые данные, включая IP-адрес, и обрабатывать сведения за рубежом. Вы можете запросить информацию о том, что, кому и куда передавалось.",
        "Основной сервер находится в Германии у провайдера Contabo.",
      ],
    },
    {
      id: "cookies",
      title: "7. Cookies и диагностика",
      paragraphs: [
        "Необходимые cookies обеспечивают вход и сохранение языка и настроек. Необязательная аналитика сайта и отчёты об ошибках браузера включаются после согласия. Выбор хранится до 365 дней. Измените его в настройках cookies.",
        "Чтобы понимать, откуда приходят на сайт, мы с вашего согласия сами анонимно считаем посещения: название сайта-источника, рекламная метка, тип страницы, тип устройства и действия за визит (открытие вакансии, нажатие на телефон, отклик). Имя, аккаунт, IP-адрес и текст поиска в этот учёт не попадают. Если вы регистрируетесь во время визита, в аккаунте сохраняется только источник, откуда вы пришли (например, Telegram или Google). Без согласия или если браузер просит не отслеживать, ничего не отправляется.",
        "В зависимости от конфигурации Vercel, Google Analytics, Яндекс Метрика и PostHog могут измерять активность или скорость открытых страниц. Sentry может получать ограниченную диагностику в браузере с согласия, а на сервере и в приложении — если включён.",
      ],
    },
    {
      id: "retention",
      title: "8. Хранение и удаление",
      paragraphs: [
        "Данные используются, пока сохраняются цель и правовое основание. Удаление аккаунта запускает удаление профиля, резюме, откликов и личных файлов. При ошибке повторите попытку или свяжитесь с нами.",
        "Для данных компании, обязательных платёжных документов, записи об удалении и резервных копий могут действовать отдельные сроки. Удаление аккаунта не стирает автоматически копии, доставленные по почте, через Telegram или работодателю.",
      ],
    },
    {
      id: "children",
      title: "9. Несовершеннолетние",
      paragraphs: [
        "Yolla рассчитана на пользователей от 16 лет. Для обработки данных несовершеннолетнего нужно письменное согласие родителя или законного представителя. Свяжитесь с нами до передачи данных.",
      ],
    },
    {
      id: "rights",
      title: "10. Ваши права и обращения",
      paragraphs: [
        "Просматривайте и исправляйте профиль. Запросите копию данных, их источник, цель, получателей, сроки и правовое основание. Напишите нам для отзыва согласия, приостановки обработки, исправления, удаления или оспаривания решения. Вы вправе обратиться в уполномоченный орган или суд.",
        "Чтобы удалить аккаунт, войдите на сайт, откройте настройки аккаунта, выберите удаление и подтвердите. Если войти не удаётся, напишите на support@yollla.uz. Не отправляйте пароль или код из СМС.",
      ],
    },
  ],
  contactLead:
    "Напишите нам по вопросам данных и сервиса. Не отправляйте пароли и одноразовые коды.",
  contactEmail: SUPPORT_EMAIL,
};

const privacyEn: LegalDocument = {
  title: "Privacy Policy",
  effectiveDate: LEGAL_EFFECTIVE_DATE,
  intro:
    "How Yolla uses data on the site and in the app, who can see it and how to change your preferences.",
  sections: [
    {
      id: "collect",
      title: "1. Account and services",
      paragraphs: [
        "Sign-in uses a phone number, email or an identifier from your chosen login provider. Your profile, experience, skills, expected pay, résumé, bookmarks and searches power the service and recommendations.",
        "We process data to fulfil your requests, protect the service and meet legal obligations. Optional features have separate controls. Registration does not authorize advertising.",
      ],
    },
    {
      id: "visibility",
      title: "2. What can an employer see?",
      paragraphs: [
        "When job offers are on, employers with matching vacancies may see your name, photo, profession, city, preferred work area, availability and match reasons. Offers start off for new profiles. Check your existing preference in account settings on the site or your profile in the app.",
        "When you apply, the employer can see your application, answers and submitted résumé, including contact details in text or files. Chat participants can see your messages. Other users may see public reviews and author names.",
      ],
    },
    {
      id: "location",
      title: "3. Area and home location",
      paragraphs: [
        "With permission, your device determines the area. Coordinates for recommendations are rounded to 0.01 degrees. Automatic location is kept for up to 30 minutes in the browser and in memory in the app. Manual selection lasts up to 180 days in the browser. Revoke device access or choose another area at any time.",
        "A home point you save for distance estimates may stay on your device, with a rounded copy on your profile. Only a separate opt-in shares an approximate area with employers reviewing active applications, including earlier active applications. Turn off sharing or remove the saved point at any time.",
        "Opening directions in Yandex shares the approximate origin and workplace coordinates with Yandex.",
      ],
    },
    {
      id: "recommendations",
      title: "4. Recommendations and AI",
      paragraphs: [
        "Job ordering can reflect area, interests, recency and paid promotion. Candidate recommendations use role, experience, skills and area. A score does not decide who is hired. You may request human review.",
        "If you choose AI features, a résumé file (PDF or photo) or interview answers may go to Anthropic and writing notes to Z.ai. Interview transcripts and scores may be stored with applications. You can complete your résumé manually. Avoid unnecessary medical, identity document or banking details. For job matching or drafting a vacancy, the app may send your role, skills and job description to Anthropic.",
      ],
    },
    {
      id: "companies",
      title: "5. Companies and listings",
      paragraphs: [
        "Company profiles and listings may appear on the site, in the app and in Telegram channels. Some entries come from public sources. Managers review evidence of authority to represent a company. Send the page link to request correction or removal.",
      ],
    },
    {
      id: "processors",
      title: "6. Service providers",
      paragraphs: [
        "Yolla runs its own Supabase backend for accounts, records and files. Depending on your choices, Google or Apple handles sign-in, Telegram delivers codes and messages, Firebase delivers push notifications, Resend delivers email, and Yandex or OpenStreetMap provides maps. Payment services may receive order references, amounts and payment status.",
        "Providers may receive network data such as IP addresses and may process information abroad. You may ask which data was sent where and to whom.",
        "The primary server is hosted by Contabo in Germany.",
      ],
    },
    {
      id: "cookies",
      title: "7. Cookies and diagnostics",
      paragraphs: [
        "Essential cookies support login, language and preferences. Optional website analytics and browser error reporting are opt-in. Your preference lasts up to 365 days. Change it in Cookie settings.",
        "To learn where people come from, we count visits ourselves, anonymously and with your permission: the referring site’s name, a campaign tag, the kind of page, the kind of device and what happened during the visit (a vacancy opened, a phone tapped, an application sent). Names, accounts, IP addresses and search text are not recorded there. If you sign up during the visit, your account keeps only the source you came from (for example, Telegram or Google). Without your permission, or if your browser asks not to be tracked, nothing is sent.",
        "When configured, Vercel, Google Analytics, Yandex Metrica and PostHog may measure public page activity or speed. Sentry may receive limited technical error details in the browser with permission and on the server and mobile app when configured.",
      ],
    },
    {
      id: "retention",
      title: "8. Retention and deletion",
      paragraphs: [
        "We use information while its purpose and legal basis remain valid. Deleting an account starts removal of the profile, résumés, applications and personal files. If deletion fails, retry or contact us.",
        "Company records, legally required transaction documents, deletion receipts and backups may have separate retention periods. Deletion cannot automatically recall copies already delivered by email, Telegram or to employers.",
      ],
    },
    {
      id: "children",
      title: "9. Minors",
      paragraphs: [
        "Yolla is for ages 16 and up. Processing a minor’s data requires written permission from a parent or legal representative. Contact us before submitting any information.",
      ],
    },
    {
      id: "rights",
      title: "10. Your rights and requests",
      paragraphs: [
        "View or correct your profile. Ask for a copy, source, purpose, recipients, retention periods and legal basis. Contact us to withdraw consent, pause processing, correct or delete information or challenge a decision. You may also contact the competent authority or a court.",
        "To delete your account, sign in on the website, open account settings, select Delete account and confirm. If you cannot sign in, contact support@yollla.uz. Never send a password or SMS code.",
      ],
    },
  ],
  contactLead:
    "Contact us about your data or the service. Do not send passwords or one-time codes.",
  contactEmail: SUPPORT_EMAIL,
};

const termsUz: LegalDocument = {
  title: "Foydalanish shartlari",
  effectiveDate: LEGAL_EFFECTIVE_DATE,
  intro:
    "Yolla ish izlovchilar va ish beruvchilarni bog‘laydi. Hisob ochishdan oldin ushbu shartlar va maxfiylik siyosatini o‘qing.",
  sections: [
    {
      id: "eligibility",
      title: "1. Kim foydalanishi mumkin?",
      paragraphs: [
        "Yolla 16 yoshdan boshlab foydalanishga mo‘ljallangan. Voyaga yetmaganlar ma’lumot kiritishdan oldin qonuniy vakilining yozma roziligi bilan bizga murojaat qilishi kerak. Har bir ish uchun qonundagi yosh va mehnat shartlari alohida qo‘llanadi.",
      ],
    },
    {
      id: "account",
      title: "2. Hisobingiz",
      paragraphs: [
        "Haqiqiy ma’lumot kiriting. Hisobingizni boshqalarga bermang. Parol va bir martalik kodlarni sir tuting. Begona kirishni sezsangiz, darhol bizga yozing.",
      ],
    },
    {
      id: "seeker",
      title: "3. Ish izlovchi",
      paragraphs: [
        "Rezyume va arizalaringiz to‘g‘ri bo‘lsin. Birovning ma’lumotlarini uning ruxsatisiz joylamang. Suhbatlarni maxfiy tuting. Ishga kirish uchun oldindan pul talab qilinsa, shikoyat yuboring.",
      ],
    },
    {
      id: "employer",
      title: "4. Ish beruvchi",
      paragraphs: [
        "Haqiqiy va vakolatingiz doirasidagi ishlarni e’lon qiling. Ish sharoiti va to‘lovini to‘g‘ri ko‘rsating. Nomzod ma’lumotlaridan faqat yollash uchun foydalaning. Ularni sotish yoki ruxsatsiz uzatish taqiqlanadi.",
        "Ochiq manbadan olingan kompaniya sahifasiga egalik vakolatini menejer tekshiradi. Profilni tuzatish, olib tashlash yoki vakillik yuzasidan e’tiroz uchun bizga sahifa havolasini yuboring.",
      ],
    },
    {
      id: "content",
      title: "5. Taqiqlangan harakatlar",
      paragraphs: [
        "Soxta vakansiyalar, firibgarlik, tahdidlar, tarmoq marketingi va kamsitish taqiqlanadi. Jins, yosh, millat, yashash joyi, din yoki kasbiy malakaga bog‘liq bo‘lmagan boshqa belgilarga qarab asossiz cheklov qo‘ymang. Ish joyi va kelish talabini aniq yozing.",
      ],
    },
    {
      id: "payments",
      title: "6. Pullik xizmatlar",
      paragraphs: [
        "Tarif, narx, muddat va limitlarni to‘lashdan oldin tekshiring. Xizmat ko‘rsatilmasa, to‘lov xato bo‘lsa yoki pulni qaytarish bo‘yicha savol tug‘ilsa, buyurtma raqami bilan bizga yozing. Karta raqami yoki tasdiqlash kodini yubormang. Qonundagi iste’molchi huquqlari saqlanadi.",
      ],
    },
    {
      id: "termination",
      title: "7. Cheklash va hisobni o‘chirish",
      paragraphs: [
        "Qoidabuzarlik bo‘lsa, Yolla e’lon yoki hisobni cheklashi mumkin. Qarorni qayta ko‘rib chiqishni so‘rashingiz mumkin. Hisobni sozlamalarda o‘chiring. Saqlanadigan yozuvlar haqida maxfiylik siyosatida o‘qing.",
      ],
    },
    {
      id: "disclaimer",
      title: "8. Tavsiyalar va qarorlar",
      paragraphs: [
        "Yolla ish topish yoki xodim yollash natijasini kafolatlamaydi. Tavsiya va AI bahosini tekshiring. Ishga qabul qilish qarorini ish beruvchi qabul qiladi. Ishga oid huquqiy oqibatli qarorlarni faqat avtomatik balga tayanib chiqarmang.",
      ],
    },
    {
      id: "law",
      title: "9. Qonun va murojaatlar",
      paragraphs: [
        "O‘zbekiston Respublikasi qonunchiligi qo‘llanadi. Masalani ko‘rib chiqishimiz uchun bizga yozishingiz mumkin. Vakolatli organ yoki qonun bo‘yicha tegishli sudga murojaat qilish huquqingiz saqlanadi.",
      ],
    },
    {
      id: "changes",
      title: "10. Yangilanishlar",
      paragraphs: [
        "Amaldagi matn va uning sanasi shu sahifada ko‘rsatiladi. Ma’lumotlardan foydalanish maqsadi o‘zgarsa, qonun talabiga muvofiq yangi rozilik olinishi kerak.",
      ],
    },
  ],
  contactLead:
    "Ma’lumotlaringiz yoki xizmat bo‘yicha savollar uchun bizga yozing. Parol yoki bir martalik kodni yubormang.",
  contactEmail: SUPPORT_EMAIL,
};

const termsRu: LegalDocument = {
  title: "Условия использования",
  effectiveDate: LEGAL_EFFECTIVE_DATE,
  intro:
    "Yolla помогает соискателям и работодателям найти друг друга. Перед регистрацией ознакомьтесь с условиями и политикой конфиденциальности.",
  sections: [
    {
      id: "eligibility",
      title: "1. Кто может пользоваться сервисом?",
      paragraphs: [
        "Сервис рассчитан на пользователей от 16 лет. До предоставления данных несовершеннолетним нужно связаться с нами с письменным согласием законного представителя. Для конкретной работы действуют установленные законом возрастные и трудовые ограничения.",
      ],
    },
    {
      id: "account",
      title: "2. Ваш аккаунт",
      paragraphs: [
        "Указывайте достоверные данные. Не передавайте аккаунт другим. Храните пароль и разовые коды в тайне. При подозрении на чужой вход сразу сообщите нам.",
      ],
    },
    {
      id: "seeker",
      title: "3. Соискатель",
      paragraphs: [
        "Указывайте достоверные сведения в резюме и откликах. Не размещайте чужие данные без разрешения. Соблюдайте конфиденциальность переписки. Сообщайте о требованиях предоплаты за трудоустройство.",
      ],
    },
    {
      id: "employer",
      title: "4. Работодатель",
      paragraphs: [
        "Публикуйте реальные вакансии в рамках своих полномочий. Точно указывайте условия и оплату. Используйте данные кандидатов только для найма. Продажа или передача без разрешения запрещена.",
        "Полномочия на управление страницей из открытых источников проверяет менеджер. Для исправления, удаления или оспаривания полномочий пришлите ссылку на страницу.",
      ],
    },
    {
      id: "content",
      title: "5. Запрещённые действия",
      paragraphs: [
        "Запрещены фиктивные вакансии, мошенничество, угрозы, сетевой маркетинг и дискриминация. Не устанавливайте необоснованные ограничения по полу, возрасту, национальности, месту жительства, религии или другим признакам, не связанным с деловыми качествами. Укажите место работы и требования к присутствию.",
      ],
    },
    {
      id: "payments",
      title: "6. Платные услуги",
      paragraphs: [
        "До оплаты проверьте тариф, цену, срок и лимиты. Если услуга не оказана, произошла ошибка оплаты или требуется возврат, сообщите номер заказа. Не присылайте номер карты и коды. Законные права потребителей сохраняются.",
      ],
    },
    {
      id: "termination",
      title: "7. Ограничение доступа и удаление аккаунта",
      paragraphs: [
        "При нарушениях Yolla может ограничить публикацию или аккаунт. Можно запросить пересмотр решения. Аккаунт удаляется в настройках. Сведения о хранении данных приведены в политике конфиденциальности.",
      ],
    },
    {
      id: "disclaimer",
      title: "8. Рекомендации и решения",
      paragraphs: [
        "Yolla не гарантирует трудоустройство или наём. Проверяйте рекомендации и оценки ИИ. Решение принимает работодатель. Не основывайте юридически значимые решения только на автоматическом балле.",
      ],
    },
    {
      id: "law",
      title: "9. Закон и обращения",
      paragraphs: [
        "Применяется законодательство Республики Узбекистан. Вы можете направить нам обращение. Сохраняется право обратиться в уполномоченный орган или суд в установленном законом порядке.",
      ],
    },
    {
      id: "changes",
      title: "10. Обновления",
      paragraphs: [
        "На этой странице размещаются текст и дата редакции. При изменении цели обработки необходимо получить новое согласие в соответствии с законом.",
      ],
    },
  ],
  contactLead:
    "Напишите нам по вопросам данных и сервиса. Не отправляйте пароли и одноразовые коды.",
  contactEmail: SUPPORT_EMAIL,
};

const termsEn: LegalDocument = {
  title: "Terms of Service",
  effectiveDate: LEGAL_EFFECTIVE_DATE,
  intro:
    "Yolla connects job seekers and employers. Read these terms and the Privacy Policy before registering.",
  sections: [
    {
      id: "eligibility",
      title: "1. Eligibility",
      paragraphs: [
        "Yolla is for ages 16 and up. Minors must contact us with written permission from a legal representative before submitting data. Legal age and work restrictions apply to each job separately.",
      ],
    },
    {
      id: "account",
      title: "2. Your account",
      paragraphs: [
        "Provide accurate details. Keep your account, password and one-time codes private. Contact us immediately if someone else accesses your account.",
      ],
    },
    {
      id: "seeker",
      title: "3. Job seekers",
      paragraphs: [
        "Keep résumés and applications accurate. Get permission before submitting another person’s data. Keep conversations confidential. Report requests for upfront payment to get a job.",
      ],
    },
    {
      id: "employer",
      title: "4. Employers",
      paragraphs: [
        "Post genuine vacancies you are authorized to fill. Describe duties and pay accurately. Use applicant data only for recruitment. Selling it or sharing it without authorization is prohibited.",
        "A manager verifies authority to manage a company page imported from public sources. Send the page link to request correction, removal or review of a claim.",
      ],
    },
    {
      id: "content",
      title: "5. Prohibited conduct",
      paragraphs: [
        "Fake jobs, fraud, threats, multi-level marketing and discrimination are prohibited. Do not impose unjustified restrictions based on sex, age, nationality, residence, religion or other factors unrelated to professional qualifications. Specify the workplace and attendance requirements.",
      ],
    },
    {
      id: "payments",
      title: "6. Paid services",
      paragraphs: [
        "Check the plan, price, duration and limits before paying. Send your order reference for a missing service, billing error or refund request. Never send card numbers or verification codes. Statutory consumer rights remain in effect.",
      ],
    },
    {
      id: "termination",
      title: "7. Restrictions and deletion",
      paragraphs: [
        "Yolla may restrict a listing or account for violations. You may request review. You can delete your account in Settings. See the Privacy Policy for information about retained records.",
      ],
    },
    {
      id: "disclaimer",
      title: "8. Recommendations and decisions",
      paragraphs: [
        "Yolla cannot guarantee a job or a hire. Review recommendations and AI scores. Employers make hiring decisions. Do not base decisions with legal consequences solely on automated scores.",
      ],
    },
    {
      id: "law",
      title: "9. Law and complaints",
      paragraphs: [
        "The laws of the Republic of Uzbekistan apply. Contact us for review. You retain the right to seek relief from a competent authority or court as provided by law.",
      ],
    },
    {
      id: "changes",
      title: "10. Updates",
      paragraphs: [
        "This page displays the terms and revision date. A change of processing purpose requires renewed consent as provided by law.",
      ],
    },
  ],
  contactLead:
    "Contact us about your data or the service. Do not send passwords or one-time codes.",
  contactEmail: SUPPORT_EMAIL,
};

export function getPrivacyPolicy(locale: string): LegalDocument {
  return locale === "en" ? privacyEn : locale === "ru" ? privacyRu : privacyUz;
}
export function getTermsOfService(locale: string): LegalDocument {
  return locale === "en" ? termsEn : locale === "ru" ? termsRu : termsUz;
}
