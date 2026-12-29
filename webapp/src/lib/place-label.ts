import { withoutApostrophes } from "@/lib/search-term";

/**
 * A place's name in the reader's language.
 *
 * Places are stored the way Uzbek speakers write them — the 14 viloyat keys
 * of `uz-districts.ts` and whatever city an employer typed — so a Russian
 * page said "Работа в Toshkent". This names each viloyat, and the cities
 * that are their centres, in Russian (with the prepositional form that
 * follows «в»: "в Ташкенте") and in English. Any other place is shown as
 * stored, in every language.
 *
 * Only labels change: URLs, filters and queries keep the stored name.
 */
type Names = { ru: string; ruIn: string; en: string };

const PLACES: Record<string, Names> = {
  // Viloyats, keyed as in UZ_DISTRICTS.
  "Toshkent shahri": { ru: "Ташкент", ruIn: "Ташкенте", en: "Tashkent" },
  "Toshkent viloyati": {
    ru: "Ташкентская область",
    ruIn: "Ташкентской области",
    en: "Tashkent Region",
  },
  Andijon: { ru: "Андижан", ruIn: "Андижане", en: "Andijan" },
  "Farg'ona": { ru: "Фергана", ruIn: "Фергане", en: "Fergana" },
  Namangan: { ru: "Наманган", ruIn: "Намангане", en: "Namangan" },
  Samarqand: { ru: "Самарканд", ruIn: "Самарканде", en: "Samarkand" },
  Buxoro: { ru: "Бухара", ruIn: "Бухаре", en: "Bukhara" },
  Navoiy: { ru: "Навои", ruIn: "Навои", en: "Navoi" },
  Qashqadaryo: {
    ru: "Кашкадарьинская область",
    ruIn: "Кашкадарьинской области",
    en: "Kashkadarya Region",
  },
  Surxondaryo: {
    ru: "Сурхандарьинская область",
    ruIn: "Сурхандарьинской области",
    en: "Surkhandarya Region",
  },
  Jizzax: { ru: "Джизак", ruIn: "Джизаке", en: "Jizzakh" },
  Sirdaryo: {
    ru: "Сырдарьинская область",
    ruIn: "Сырдарьинской области",
    en: "Syrdarya Region",
  },
  Xorazm: { ru: "Хорезм", ruIn: "Хорезме", en: "Khorezm" },
  "Qoraqalpog'iston": {
    ru: "Каракалпакстан",
    ruIn: "Каракалпакстане",
    en: "Karakalpakstan",
  },
  // Cities typed on their own: the capital and the regional centres whose
  // name differs from their viloyat's.
  Toshkent: { ru: "Ташкент", ruIn: "Ташкенте", en: "Tashkent" },
  Nukus: { ru: "Нукус", ruIn: "Нукусе", en: "Nukus" },
  Qarshi: { ru: "Карши", ruIn: "Карши", en: "Karshi" },
  Termiz: { ru: "Термез", ruIn: "Термезе", en: "Termez" },
  Guliston: { ru: "Гулистан", ruIn: "Гулистане", en: "Gulistan" },
  Urganch: { ru: "Ургенч", ruIn: "Ургенче", en: "Urgench" },
  "Qo'qon": { ru: "Коканд", ruIn: "Коканде", en: "Kokand" },
  "Marg'ilon": { ru: "Маргилан", ruIn: "Маргилане", en: "Margilan" },
  Chirchiq: { ru: "Чирчик", ruIn: "Чирчике", en: "Chirchiq" },
  Olmaliq: { ru: "Алмалык", ruIn: "Алмалыке", en: "Almalyk" },
  Angren: { ru: "Ангрен", ruIn: "Ангрене", en: "Angren" },
  Xiva: { ru: "Хива", ruIn: "Хиве", en: "Khiva" },
};

const fold = (name: string) =>
  withoutApostrophes(name).replace(/\s+/g, " ").trim();

const BY_FOLDED = new Map<string, Names>(
  Object.entries(PLACES).map(([name, names]) => [fold(name), names]),
);

/** Exposed for tests. */
export const PLACE_NAMES: Readonly<Record<string, Names>> = PLACES;

/**
 * `name` is the place as a title or list item names it; `in` is the form
 * that follows "in" — the Russian prepositional case, the plain name in
 * Uzbek and English (whose templates carry their own suffix/preposition).
 */
export function placeLabel(
  locale: string,
  stored: string,
): { name: string; in: string } {
  const names = locale === "uz" ? undefined : BY_FOLDED.get(fold(stored));
  if (!names) return { name: stored, in: stored };
  if (locale === "ru") return { name: names.ru, in: names.ruIn };
  return { name: names.en, in: names.en };
}

/**
 * `placeLabel` for a landing page's title and text. The capital is stored as
 * "Toshkent shahri", but people say and search "Toshkentda ish".
 */
export function landingPlaceLabel(
  locale: string,
  stored: string,
): { name: string; in: string } {
  if (locale === "uz" && stored === "Toshkent shahri")
    return { name: "Toshkent", in: "Toshkent" };
  return placeLabel(locale, stored);
}

/** `placeLabel(...).name` for a place that may be missing. */
export function placeNameLabel(
  locale: string,
  stored: string | null | undefined,
): string | null {
  return stored ? placeLabel(locale, stored).name : null;
}
