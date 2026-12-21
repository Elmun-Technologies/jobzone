const text = {
  daily: ["Kunlik ishlar", "Подённая работа", "Daily jobs"],
  today: ["Bugun", "Сегодня", "Today"],
  tomorrow: ["Ertaga", "Завтра", "Tomorrow"],
  places: ["Bo‘sh joylar", "Места", "Places"],
  payment: ["To‘lov muddati", "Срок выплаты", "Payment due"],
  details: ["Batafsil", "Подробнее", "Details"],
  shift: ["Bir kunlik smena", "Разовая смена", "Single shift"],
  start: ["Boshlanishi", "Начало", "Start"],
  end: ["Tugashi", "Окончание", "End"],
  shiftNote: [
    "Smena uchun kunlik stavka, kafolatlangan haq, aniq manzil va to‘rtta maydonni kiriting. Vaqt Toshkent bo‘yicha.",
    "Для смены укажите дневную ставку, гарантию, адрес и все четыре поля. Время Ташкента.",
    "Use a guaranteed daily rate, street address and all four fields. Times are in Tashkent.",
  ],
  reserved: ["Joy tasdiqlandi", "Место подтверждено", "Reserved"],
  reserve: ["Joyni tasdiqlash", "Подтвердить место", "Reserve place"],
  finish: ["Smenani yakunlash", "Завершить смену", "Finish shift"],
  finished: ["Smena yakunlandi", "Смена завершена", "Shift ended"],
  paid: ["Haqni oldim", "Оплата получена", "Payment received"],
  dispute: [
    "Pulni olmadim · Menejerga xabar",
    "Нет оплаты · Сообщить",
    "Report missing pay",
  ],
  disputed: [
    "Menejerga yuborildi",
    "Передано менеджеру",
    "Reported to a manager",
  ],
  retry: ["Qayta urinib ko‘ring", "Повторите попытку", "Please retry"],
  empty: [
    "Bu kunga bo‘sh smena yo‘q",
    "Свободных смен на этот день нет",
    "No open shifts for this day",
  ],
  fixed: ["Kafolatlangan haq", "Гарантированная оплата", "Guaranteed pay"],
  bonus: ["Bonus chegarasi", "Максимальная премия", "Maximum bonus"],
  breakdown: [
    "Eng kam maoshni kafolatlayman. Eng yuqori summa bonus bilan birga ko‘rsatilgan.",
    "Минимум гарантирован. Максимум включает премию.",
    "I guarantee the minimum. The maximum includes any bonus.",
  ],
  queue: [
    "Javob kutayotgan arizalar",
    "Заявки без ответа",
    "Applications awaiting a response",
  ],
  interviews: ["Suhbatlar", "Собеседования", "Interviews"],
  late: ["48 soatdan oshdi", "Более 48 часов", "Over 48 hours"],
  waiting: ["Javob kutilmoqda", "Ожидает ответа", "Awaiting reply"],
  offer: ["Vaqt taklif qilish", "Предложить время", "Offer times"],
  accepted: [
    "Suhbat tasdiqlandi",
    "Собеседование подтверждено",
    "Interview confirmed",
  ],
  accept: ["Tanlash", "Выбрать", "Confirm"],
  decline: [
    "Boshqa vaqt so‘rash",
    "Попросить другое время",
    "Request another time",
  ],
  cancel: ["Bekor qilish", "Отменить", "Cancel"],
  cancelled: ["Bekor qilindi", "Отменено", "Cancelled"],
  declined: [
    "Boshqa vaqt kerak",
    "Нужно другое время",
    "Another time requested",
  ],
  offered: ["Taklif yuborildi", "Время предложено", "Times proposed"],
  clock: [
    "Toshkent vaqti · Ikkinchi vaqt ixtiyoriy",
    "Время Ташкента · Второе время по желанию",
    "Tashkent time · Second option is optional",
  ],
  expired: ["Vaqt o‘tgan", "Время прошло", "Expired"],
  error: [
    "Vaqt band, eskirgan yoki ariza o‘zgargan. Yangilab, yana urinib ko‘ring.",
    "Время занято, истекло или заявка изменилась. Обновите страницу.",
    "Time unavailable or application changed. Refresh and retry.",
  ],
  market: [
    "Hudud va soha bo‘yicha boshlang‘ich haq medianasi",
    "Медиана начальной оплаты в регионе и отрасли",
    "Median starting pay in this region and sector",
  ],
  sample: ["ta o‘xshash e’lon", "похожих вакансий", "comparable vacancies"],
  hours: ["soat", "ч", "h"],
  response: [
    "Birinchi qarorgacha o‘rtacha vaqt",
    "Среднее время до первого решения",
    "Average time to first decision",
  ],
  answers: ["ta javob · 90 kun", "ответов · 90 дней", "replies · 90 days"],
  matched: [
    "Profilingizdagi mos ko‘nikmalar",
    "Совпавшие навыки профиля",
    "Profile skills that match",
  ],
  missing: [
    "Profilingizda ko‘rsatilmagan",
    "Не указано в профиле",
    "Not listed in your profile",
  ],
  learn: [
    "Qisqa kurslar va sertifikatlar",
    "Мини-курсы и сертификаты",
    "Short courses and certificates",
  ],
  usage: ["Ishlatilgan limit", "Использовано", "Current usage"],
  suggest: [
    "Ko‘proq limit kerak bo‘lsa",
    "Если нужно больше",
    "For more capacity",
  ],
  more: ["Yana ko‘rsatish", "Показать ещё", "Show more"],
  profile: ["Arizalarni ochish", "Открыть заявки", "View applications"],
};
export function hiringCopy(locale: string) {
  const i = locale === "ru" ? 1 : locale === "en" ? 2 : 0;
  return (key: keyof typeof text) => text[key][i];
}

// Uzbekistan has no daylight saving. One numeric representation on Node,
// iOS and browsers without Uzbek ICU data avoids conflicting times.
export function localTime(iso: string) {
  const d = new Date(Date.parse(iso) + 5 * 3600000).toISOString();
  return (
    d.slice(0, 10).split("-").reverse().join(".") + " · " + d.slice(11, 16)
  );
}
