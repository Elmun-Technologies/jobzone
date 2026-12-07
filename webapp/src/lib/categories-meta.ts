import type { JobCategory } from "@/lib/data/types";
import { withoutApostrophes } from "@/lib/search-term";

// Maps a job category to a representative emoji for the landing-page grid.
// Matching is keyword-based on the slug + name (lowercased), so it tolerates
// the localized category names seeded in `job_categories` without an exact
// enum. First matching rule wins; unmatched categories fall back to 💼.
const RULES: { match: string[]; emoji: string }[] = [
  { match: ["it", "dastur", "program", "developer", "software"], emoji: "💻" },
  { match: ["sotuv", "savdo", "retail", "sales", "call"], emoji: "🛒" },
  {
    match: ["restoran", "horeca", "kafe", "cafe", "bar", "oshxona"],
    emoji: "🍽️",
  },
  {
    match: ["ishlab chiqarish", "tekstil", "production", "factory", "zavod"],
    emoji: "🏭",
  },
  {
    match: [
      "logistika",
      "transport",
      "ombor",
      "yetkaz",
      "delivery",
      "warehouse",
    ],
    emoji: "🚚",
  },
  {
    match: ["qurilish", "ta'mir", "tamir", "construction", "remont", "servis"],
    emoji: "🏗️",
  },
  { match: ["haydovchi", "driver", "shofyor"], emoji: "🚗" },
  { match: ["qo'riq", "qoriq", "security", "guard", "post"], emoji: "🛡️" },
  {
    match: ["tozalash", "kli ning", "cleaning", "klining", "farrosh"],
    emoji: "🧹",
  },
  { match: ["salon", "go'zal", "gozal", "beauty", "sartarosh"], emoji: "💇" },
  { match: ["qishloq", "agro", "agriculture", "fermer"], emoji: "🌾" },
  {
    match: ["chet el", "foreign", "migrats", "xorij", "aqsh", "usa"],
    emoji: "✈️",
  },
  {
    match: ["ta'lim", "talim", "education", "fan", "o'qituvchi", "oqituvchi"],
    emoji: "📚",
  },
  { match: ["marketing", "media", "pr", "smm", "reklama"], emoji: "📣" },
  { match: ["buxgalter", "moliya", "finance", "audit", "bank"], emoji: "💰" },
  {
    match: ["tibbiyot", "farma", "medical", "health", "shifo", "tibbiy"],
    emoji: "🏥",
  },
  {
    match: ["ma'muriy", "mamuriy", "admin", "hr", "menejment", "ofis"],
    emoji: "📋",
  },
  {
    match: ["enaga", "uy ishchi", "nanny", "household", "tarbiyachi"],
    emoji: "🏠",
  },
  {
    match: ["umumiy ishchi", "general", "worker", "ishchi", "razno"],
    emoji: "👷",
  },
];

const FALLBACK = "💼";

/** Picks a representative emoji for a job category. */
export function categoryEmoji(
  category: Pick<JobCategory, "slug" | "name">,
): string {
  const haystack = withoutApostrophes(`${category.slug} ${category.name}`);
  for (const rule of RULES) {
    if (rule.match.some((kw) => haystack.includes(withoutApostrophes(kw))))
      return rule.emoji;
  }
  return FALLBACK;
}

// A real photo per trade for the home page's category cards — keyword-matched
// the same way as the emoji above. A banner set in the admin category CMS
// always wins (categoryImage below); these are the defaults that keep a new
// category from rendering as a grey box. Unmatched trades get no photo and
// render as a plain card rather than an unrelated stock image.
const PHOTO_RULES: { match: string[]; photo: string }[] = [
  {
    match: ["haydovchi", "driver", "shofyor", "transport", "taksi", "avto"],
    photo: "truck",
  },
  {
    match: ["kuryer", "courier", "yetkaz", "delivery", "dostav"],
    photo: "courier",
  },
  {
    match: ["ombor", "logistika", "warehouse", "sklad", "yuk"],
    photo: "warehouse2",
  },
  {
    match: ["restoran", "horeca", "kafe", "cafe", "oshxona", "oshpaz"],
    photo: "chef",
  },
  {
    match: ["qurilish", "ta'mir", "tamir", "construction", "remont"],
    photo: "construction",
  },
  {
    match: ["tozalash", "cleaning", "klining", "farrosh"],
    photo: "cleaning",
  },
  {
    match: ["tibbiyot", "tibbiy", "medical", "health", "shifo", "farma"],
    photo: "nurse",
  },
  {
    match: ["sotuv", "savdo", "retail", "sales", "kassir", "do'kon"],
    photo: "cashier",
  },
  {
    match: [
      "ishlab chiqarish",
      "production",
      "zavod",
      "factory",
      "elektr",
      "texnik",
      "usta",
      "servis",
    ],
    photo: "electrician",
  },
];

/**
 * The photo for a category card: the CMS banner when the team set one,
 * otherwise a matching stock photo from /public/images/jobs, otherwise null.
 */
export function categoryImage(category: JobCategory): string | null {
  if (category.bannerUrl) return category.bannerUrl;
  return tradePhoto(`${category.slug} ${category.name}`);
}

/**
 * The stock trade photo for free text naming a category (a job's
 * category name, say) — the same rules as the category cards, and the
 * twin of the app's `categoryPhoto` (lib/features/jobs/presentation).
 */
export function tradePhoto(text: string | null | undefined): string | null {
  if (!text) return null;
  const haystack = withoutApostrophes(text);
  for (const rule of PHOTO_RULES) {
    if (rule.match.some((kw) => haystack.includes(withoutApostrophes(kw))))
      return `/images/jobs/${rule.photo}.webp`;
  }
  return null;
}
