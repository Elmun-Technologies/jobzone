import { jobSearchWords } from "@/lib/search-term";

/**
 * Profession landings — "kassir ishi", "вакансии водителя", "welder jobs".
 * Each is a public page at /kasb/[slug] (and /kasb/[slug]/[region]) over the
 * same keyword search /jobs?q=… runs.
 *
 * `q` is a head word of an occupation group in `public.occupation_aliases`
 * (0136/0140). Every vacancy whose title names that occupation in any script
 * or language (Кассир, кассир, cashier, kasir…) carries the group's words in
 * its `search_text`, so one Latin word finds them all — the same match the
 * site search already makes, and the count can never disagree with /jobs.
 * Keep `q` to a word that group contains, or Russian and Cyrillic titles
 * drop out of the page.
 *
 * Slugs are Uzbek Latin in every locale, as for the trade and collection
 * landings. `category` is the job_categories slug the profession sits
 * under, when there is one, for the trade's guide and the back link.
 */
export interface Profession {
  slug: string;
  q: string;
  category: string | null;
  /** Uzbek, in-sentence form: "kassir". */
  uz: string;
  /** Russian name, for a link: «Кассир». */
  ru: string;
  /** Russian genitive, as in «Вакансии кассира». */
  ruGen: string;
  /** English, in-sentence form: "cashier". */
  en: string;
}

export const PROFESSIONS_SEO: readonly Profession[] = [
  {
    slug: "haydovchi",
    q: "haydovchi",
    category: "driver",
    uz: "haydovchi",
    ru: "Водитель",
    ruGen: "водителя",
    en: "driver",
  },
  {
    slug: "sotuvchi",
    q: "sotuvchi",
    category: "retail",
    uz: "sotuvchi",
    ru: "Продавец",
    ruGen: "продавца",
    en: "shop assistant",
  },
  {
    slug: "kassir",
    q: "kassir",
    category: "retail",
    uz: "kassir",
    ru: "Кассир",
    ruGen: "кассира",
    en: "cashier",
  },
  {
    slug: "kuryer",
    q: "kuryer",
    category: "logistics-delivery",
    uz: "kuryer",
    ru: "Курьер",
    ruGen: "курьера",
    en: "courier",
  },
  {
    slug: "oshpaz",
    q: "oshpaz",
    category: "horeca",
    uz: "oshpaz",
    ru: "Повар",
    ruGen: "повара",
    en: "cook",
  },
  {
    slug: "ofitsiant",
    q: "ofitsiant",
    category: "horeca",
    uz: "ofitsiant",
    ru: "Официант",
    ruGen: "официанта",
    en: "waiter",
  },
  {
    slug: "barista",
    q: "barista",
    category: "horeca",
    uz: "barista",
    ru: "Бариста",
    ruGen: "бариста",
    en: "barista",
  },
  {
    slug: "omborchi",
    q: "omborchi",
    category: "warehouse",
    uz: "omborchi",
    ru: "Кладовщик",
    ruGen: "кладовщика",
    en: "storekeeper",
  },
  {
    slug: "yukchi",
    q: "yukchi",
    category: "warehouse",
    uz: "yukchi",
    ru: "Грузчик",
    ruGen: "грузчика",
    en: "loader",
  },
  {
    slug: "farrosh",
    q: "farrosh",
    category: "cleaning",
    uz: "farrosh",
    ru: "Уборщик",
    ruGen: "уборщика",
    en: "cleaner",
  },
  {
    slug: "qorovul",
    q: "qorovul",
    category: "security",
    uz: "qorovul",
    ru: "Охранник",
    ruGen: "охранника",
    en: "security guard",
  },
  {
    slug: "quruvchi",
    q: "quruvchi",
    category: "construction",
    uz: "quruvchi",
    ru: "Строитель",
    ruGen: "строителя",
    en: "builder",
  },
  {
    slug: "elektrik",
    q: "elektrik",
    category: "construction",
    uz: "elektrik",
    ru: "Электрик",
    ruGen: "электрика",
    en: "electrician",
  },
  {
    slug: "payvandchi",
    q: "payvandchi",
    category: "construction",
    uz: "payvandchi",
    ru: "Сварщик",
    ruGen: "сварщика",
    en: "welder",
  },
  {
    slug: "santexnik",
    q: "santexnik",
    category: "construction",
    uz: "santexnik",
    ru: "Сантехник",
    ruGen: "сантехника",
    en: "plumber",
  },
  {
    slug: "tikuvchi",
    q: "tikuvchi",
    category: "manufacturing",
    uz: "tikuvchi",
    ru: "Швея",
    ruGen: "швеи",
    en: "sewing machinist",
  },
  {
    slug: "mexanik",
    q: "mexanik",
    category: null,
    uz: "mexanik",
    ru: "Механик",
    ruGen: "механика",
    en: "mechanic",
  },
  {
    slug: "muhandis",
    q: "muhandis",
    category: "engineering",
    uz: "muhandis",
    ru: "Инженер",
    ruGen: "инженера",
    en: "engineer",
  },
  {
    slug: "operator",
    q: "operator",
    category: "support",
    uz: "operator",
    ru: "Оператор",
    ruGen: "оператора",
    en: "operator",
  },
  {
    slug: "menejer",
    q: "menejer",
    category: null,
    uz: "menejer",
    ru: "Менеджер",
    ruGen: "менеджера",
    en: "manager",
  },
  {
    slug: "administrator",
    q: "administrator",
    category: null,
    uz: "administrator",
    ru: "Администратор",
    ruGen: "администратора",
    en: "administrator",
  },
  {
    slug: "buxgalter",
    q: "buxgalter",
    category: "finance",
    uz: "buxgalter",
    ru: "Бухгалтер",
    ruGen: "бухгалтера",
    en: "accountant",
  },
  {
    slug: "marketolog",
    q: "marketolog",
    category: "marketing",
    uz: "marketolog",
    ru: "Маркетолог",
    ruGen: "маркетолога",
    en: "marketer",
  },
  {
    slug: "dizayner",
    q: "dizayner",
    category: "design",
    uz: "dizayner",
    ru: "Дизайнер",
    ruGen: "дизайнера",
    en: "designer",
  },
  {
    slug: "dasturchi",
    q: "dasturchi",
    category: null,
    uz: "dasturchi",
    ru: "Программист",
    ruGen: "программиста",
    en: "developer",
  },
  {
    slug: "oqituvchi",
    q: "oqituvchi",
    category: null,
    uz: "oʻqituvchi",
    ru: "Учитель",
    ruGen: "учителя",
    en: "teacher",
  },
  {
    slug: "hamshira",
    q: "hamshira",
    category: null,
    uz: "hamshira",
    ru: "Медсестра",
    ruGen: "медсестры",
    en: "nurse",
  },
  {
    slug: "shifokor",
    q: "shifokor",
    category: null,
    uz: "shifokor",
    ru: "Врач",
    ruGen: "врача",
    en: "doctor",
  },
  {
    slug: "sartarosh",
    q: "sartarosh",
    category: "beauty",
    uz: "sartarosh",
    ru: "Парикмахер",
    ruGen: "парикмахера",
    en: "hairdresser",
  },
  {
    slug: "tarjimon",
    q: "tarjimon",
    category: null,
    uz: "tarjimon",
    ru: "Переводчик",
    ruGen: "переводчика",
    en: "translator",
  },
  {
    slug: "yurist",
    q: "yurist",
    category: null,
    uz: "yurist",
    ru: "Юрист",
    ruGen: "юриста",
    en: "lawyer",
  },
];

const BY_SLUG = new Map(PROFESSIONS_SEO.map((p) => [p.slug, p]));

export function professionBySlug(slug: string): Profession | null {
  return BY_SLUG.get(slug) ?? null;
}

/** Path of a profession page, country-wide or in one region (by its
 * /hudud slug). */
export function professionPath(slug: string, regionSlug?: string | null) {
  return regionSlug ? `kasb/${slug}/${regionSlug}` : `kasb/${slug}`;
}

/** The folded word the search matches in `search_text`, exactly as
 * applyJobFilters builds it from `q`. */
export function professionWord(p: Profession): string {
  return jobSearchWords(p.q)[0] ?? p.q;
}

/** Whether a vacancy's folded `search_text` falls under the profession —
 * the in-memory twin of the `.like("search_text", "%word%")` filter. */
export function professionMatches(p: Profession, searchText: string): boolean {
  return searchText.includes(professionWord(p));
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s;
}

/** The message parameters for a profession in the page's language:
 * `name` in a sentence, `Name` to start one, `gen` (Russian genitive). */
export function professionNames(
  p: Profession,
  locale: string,
): { name: string; Name: string; gen: string } {
  const name = locale === "en" ? p.en : p.uz;
  return { name, Name: capitalize(name), gen: p.ruGen };
}

/** A short label for a link chip, in the page's language. */
export function professionLabel(p: Profession, locale: string): string {
  if (locale === "ru") return p.ru;
  return capitalize(locale === "en" ? p.en : p.uz);
}
