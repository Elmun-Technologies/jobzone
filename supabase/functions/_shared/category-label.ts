/**
 * A trade's name in the bot's language, by `job_categories.slug`.
 *
 * The stored name is English (the seed) and must never reach a reader as is.
 * These are the same words as the web (`webapp/src/lib/category-label.ts`)
 * and the app (`category_label.dart`); a test holds this table to the web's.
 * A trade the table does not know (added in the admin CMS) shows nothing.
 */
export type LabelLang = "uz" | "ru";

export const CATEGORY_LABELS: Readonly<Record<string, Record<LabelLang, string>>> = {
  engineering: { uz: "Muhandislik", ru: "Инженерия" },
  design: { uz: "Dizayn", ru: "Дизайн" },
  product: { uz: "Mahsulot", ru: "Продукт" },
  marketing: { uz: "Marketing", ru: "Маркетинг" },
  sales: { uz: "Sotuv", ru: "Продажи" },
  finance: { uz: "Moliya", ru: "Финансы" },
  hr: { uz: "Kadrlar", ru: "Кадры" },
  support: { uz: "Mijozlarga yordam", ru: "Поддержка клиентов" },
  "data-ai": { uz: "Data va AI", ru: "Данные и AI" },
  operations: { uz: "Operatsiyalar", ru: "Операции" },
  horeca: { uz: "Restoran va mehmonxona", ru: "Рестораны и гостеприимство" },
  retail: { uz: "Chakana savdo", ru: "Розница и продажи" },
  "logistics-delivery": { uz: "Logistika va yetkazib berish", ru: "Логистика и доставка" },
  construction: { uz: "Qurilish", ru: "Строительство" },
  driver: { uz: "Haydovchilar", ru: "Водители" },
  warehouse: { uz: "Ombor", ru: "Склад" },
  security: { uz: "Qoʻriqlash", ru: "Охрана" },
  cleaning: { uz: "Tozalash", ru: "Клининг" },
  beauty: { uz: "Goʻzallik va salon", ru: "Красота и салон" },
  manufacturing: { uz: "Ishlab chiqarish", ru: "Производство" },
  agriculture: { uz: "Qishloq xoʻjaligi", ru: "Сельское хозяйство" },
  "foreign-jobs": { uz: "Xorijiy ishlar", ru: "Работа за рубежом" },
};

export function categoryLabel(slug: string | null | undefined, lang: LabelLang): string | null {
  if (!slug) return null;
  return CATEGORY_LABELS[slug]?.[lang] ?? null;
}
