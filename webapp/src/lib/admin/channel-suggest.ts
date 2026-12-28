import { UZ_REGIONS } from "@/lib/uz-regions";

/**
 * A first guess at where a channel that registered itself (0108) belongs,
 * read from its title and @username: the region it names and the language
 * it is written in. The admin form opens with these picked; the admin still
 * decides and saves. No guess for the trade: a channel's name rarely says it,
 * except that it is for daily work (0164).
 */

/** Stands for daily work where the form picks a trade; never a category id. */
export const DAILY_CHANNEL = "daily";

export interface ChannelSuggestion {
  region: string | null;
  lang: "uz" | "ru";
  daily: boolean;
}

// Each region by the names a channel may use for it: Uzbek, Russian, English
// spellings and the main city. Tashkent region is checked before the city.
const REGION_ALIASES: readonly (readonly [string, readonly string[]])[] = [
  [
    "Toshkent viloyati",
    [
      "toshkent viloyat",
      "toshkentviloyat",
      "ташкентская обл",
      "tashkent region",
      "tashkentregion",
      "тошкент вилоят",
    ],
  ],
  ["Toshkent shahri", ["toshkent", "tashkent", "ташкент", "тошкент"]],
  ["Andijon", ["andijon", "andijan", "андижан", "андижон"]],
  ["Farg'ona", ["fargona", "fergana", "farghona", "фергана", "фарғона"]],
  ["Namangan", ["namangan", "наманган"]],
  ["Samarqand", ["samarqand", "samarkand", "самарканд", "самарқанд"]],
  ["Buxoro", ["buxoro", "bukhara", "buhara", "бухар", "бухоро"]],
  ["Navoiy", ["navoiy", "navoi", "навои", "навоий"]],
  [
    "Qashqadaryo",
    [
      "qashqadaryo",
      "kashkadarya",
      "кашкадар",
      "қашқадарё",
      "qarshi",
      "karshi",
      "карши",
      "қарши",
    ],
  ],
  [
    "Surxondaryo",
    [
      "surxondaryo",
      "surkhandarya",
      "сурхандар",
      "сурхондарё",
      "termiz",
      "termez",
      "термез",
    ],
  ],
  ["Jizzax", ["jizzax", "jizzakh", "jizzak", "джизак", "жиззах"]],
  [
    "Sirdaryo",
    [
      "sirdaryo",
      "syrdarya",
      "сырдар",
      "сирдарё",
      "guliston",
      "gulistan",
      "гулистан",
    ],
  ],
  [
    "Xorazm",
    [
      "xorazm",
      "khorezm",
      "horezm",
      "хорезм",
      "хоразм",
      "urganch",
      "urgench",
      "ургенч",
    ],
  ],
  [
    "Qoraqalpog'iston",
    ["qoraqalpog", "karakalpak", "каракалпак", "қорақалпоғ", "nukus", "нукус"],
  ],
];

function fold(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[ʻʼ'‘’`]/g, "")
    .replace(/ё/g, "е")
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function suggestChannelPlacement(input: {
  title: string | null;
  username: string | null;
}): ChannelSuggestion {
  const text = fold(`${input.title ?? ""} ${input.username ?? ""}`);
  const squashed = text.replace(/\s+/g, "");
  let region: string | null = null;
  for (const [name, aliases] of REGION_ALIASES) {
    if (
      aliases.some(
        (a) => text.includes(a) || squashed.includes(a.replace(/\s+/g, "")),
      )
    ) {
      region = name;
      break;
    }
  }
  // Only the canonical names the routing knows (UZ_REGIONS).
  if (region && !UZ_REGIONS.includes(region)) region = null;

  // Russian when the title is mostly Cyrillic without Uzbek Cyrillic letters.
  const title = input.title ?? "";
  const cyr = (title.match(/[а-яё]/gi) ?? []).length;
  const lat = (title.match(/[a-z]/gi) ?? []).length;
  const uzCyr = /[ўқғҳ]/i.test(title);
  const lang = cyr > lat && !uzCyr ? "ru" : "uz";

  const daily = /kunlik|кунлик|ежедневн|подработ|daily/.test(text);

  return { region, lang, daily };
}
