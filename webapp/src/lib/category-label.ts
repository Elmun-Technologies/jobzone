import { withoutApostrophes } from "@/lib/search-term";

/**
 * A trade's name in the reader's language.
 *
 * `job_categories.name` is one string for everyone — the seed writes it in
 * English ("Construction"), the admin CMS may rename it — so rendering it as
 * is puts English into an Uzbek page. The mobile app has always shown these
 * through its ARB strings (`category_label.dart`); this is the web twin, with
 * the same words (a test holds the two together).
 *
 * The vacancy feed carries only the name, not the slug, so a name is resolved
 * back to its slug through every name a trade is known by: the seed's English
 * name and the label in each language (so a category the team renamed to its
 * Uzbek label still resolves). A trade the table does not know — one added
 * in the CMS — renders as stored.
 *
 * Only labels change: filters, URLs and queries keep the stored name.
 */
type Labels = { uz: string; ru: string; en: string };

const LABELS: Record<string, Labels & { seed: string }> = {
  engineering: {
    seed: "Engineering",
    uz: "Muhandislik",
    ru: "Инженерия",
    en: "Engineering",
  },
  design: { seed: "Design", uz: "Dizayn", ru: "Дизайн", en: "Design" },
  product: { seed: "Product", uz: "Mahsulot", ru: "Продукт", en: "Product" },
  marketing: {
    seed: "Marketing",
    uz: "Marketing",
    ru: "Маркетинг",
    en: "Marketing",
  },
  sales: { seed: "Sales", uz: "Sotuv", ru: "Продажи", en: "Sales" },
  finance: { seed: "Finance", uz: "Moliya", ru: "Финансы", en: "Finance" },
  hr: {
    seed: "Human Resources",
    uz: "Kadrlar",
    ru: "Кадры",
    en: "Human Resources",
  },
  support: {
    seed: "Customer Support",
    uz: "Mijozlarga yordam",
    ru: "Поддержка клиентов",
    en: "Customer Support",
  },
  "data-ai": {
    seed: "Data & AI",
    uz: "Data va AI",
    ru: "Данные и AI",
    en: "Data & AI",
  },
  operations: {
    seed: "Operations",
    uz: "Operatsiyalar",
    ru: "Операции",
    en: "Operations",
  },
  horeca: {
    seed: "Restaurants & Hospitality",
    uz: "Restoran va mehmonxona",
    ru: "Рестораны и гостеприимство",
    en: "Restaurants & Hospitality",
  },
  retail: {
    seed: "Retail & Sales",
    uz: "Chakana savdo",
    ru: "Розница и продажи",
    en: "Retail & Sales",
  },
  "logistics-delivery": {
    seed: "Logistics & Delivery",
    uz: "Logistika va yetkazib berish",
    ru: "Логистика и доставка",
    en: "Logistics & Delivery",
  },
  construction: {
    seed: "Construction",
    uz: "Qurilish",
    ru: "Строительство",
    en: "Construction",
  },
  driver: {
    seed: "Drivers",
    uz: "Haydovchilar",
    ru: "Водители",
    en: "Drivers",
  },
  warehouse: {
    seed: "Warehouse",
    uz: "Ombor",
    ru: "Склад",
    en: "Warehouse",
  },
  security: {
    seed: "Security",
    uz: "Qoʻriqlash",
    ru: "Охрана",
    en: "Security",
  },
  cleaning: {
    seed: "Cleaning",
    uz: "Tozalash",
    ru: "Клининг",
    en: "Cleaning",
  },
  beauty: {
    seed: "Beauty & Salon",
    uz: "Goʻzallik va salon",
    ru: "Красота и салон",
    en: "Beauty & Salon",
  },
  manufacturing: {
    seed: "Manufacturing",
    uz: "Ishlab chiqarish",
    ru: "Производство",
    en: "Manufacturing",
  },
  agriculture: {
    seed: "Agriculture",
    uz: "Qishloq xoʻjaligi",
    ru: "Сельское хозяйство",
    en: "Agriculture",
  },
  "foreign-jobs": {
    seed: "Foreign Jobs",
    uz: "Xorijiy ishlar",
    ru: "Работа за рубежом",
    en: "Foreign Jobs",
  },
};

/** Every name a known trade goes by, folded like a search term → slug. */
const SLUG_BY_NAME = new Map<string, string>();
for (const [slug, l] of Object.entries(LABELS)) {
  for (const name of [l.seed, l.uz, l.ru, l.en])
    SLUG_BY_NAME.set(fold(name), slug);
}

function fold(name: string): string {
  return withoutApostrophes(name).replace(/\s+/g, " ").trim();
}

/** Exposed for the parity test with the mobile ARB strings. */
export const CATEGORY_LABELS: Readonly<Record<string, Labels>> = LABELS;

/**
 * The label for a trade in `locale`: by slug when the caller has it,
 * otherwise by its stored name. Unknown trades come back as given.
 */
export function categoryLabel(
  locale: string,
  category: { slug?: string | null; name?: string | null },
): string {
  const slug =
    (category.slug && LABELS[category.slug] ? category.slug : null) ??
    (category.name ? SLUG_BY_NAME.get(fold(category.name)) : undefined);
  const labels = slug ? LABELS[slug] : undefined;
  if (!labels) return category.name ?? category.slug ?? "";
  return labels[locale as keyof Labels] ?? labels.uz;
}

/** `categoryLabel` for a stored name that may be missing. */
export function categoryNameLabel(
  locale: string,
  name: string | null | undefined,
): string | null {
  return name ? categoryLabel(locale, { name }) : null;
}

/** A trade's label inside an Uzbek sentence ("Toshkentda haydovchilar ishi"):
 * the other languages' templates start with it or quote it. */
export function inlineCategoryLabel(locale: string, label: string): string {
  return locale === "uz"
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;
}
