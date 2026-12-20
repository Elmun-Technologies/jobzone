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

// One photo per seeded category, none used twice: our own files where we
// have them, licensed Unsplash photos (free for commercial use) for the rest.
// Keyed by slug, and matched by the stored English name for a job's
// category. Unsplash photos are served from its CDN, as Unsplash asks.
const unsplash = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=75`;

const CATEGORY_PHOTOS: Record<string, { name: string; photo: string }> = {
  horeca: {
    name: "restaurants & hospitality",
    photo: "/images/jobs/chef.webp",
  },
  retail: { name: "retail & sales", photo: "/images/jobs/cashier.webp" },
  cleaning: { name: "cleaning", photo: "/images/jobs/cleaning.webp" },
  construction: {
    name: "construction",
    photo: "/images/jobs/construction.webp",
  },
  "logistics-delivery": {
    name: "logistics & delivery",
    photo: "/images/jobs/courier.webp",
  },
  driver: { name: "drivers", photo: "/images/jobs/truck.webp" },
  warehouse: { name: "warehouse", photo: "/images/jobs/warehouse2.webp" },
  sales: { name: "sales", photo: unsplash("photo-1556742049-0cfed4f6a45d") },
  manufacturing: {
    name: "manufacturing",
    photo: unsplash("photo-1741183397795-324643563b7f"),
  },
  engineering: {
    name: "engineering",
    photo: unsplash("photo-1787039467622-ddec5c24320c"),
  },
  agriculture: {
    name: "agriculture",
    photo: unsplash("photo-1717702576954-c07131c54169"),
  },
  beauty: {
    name: "beauty & salon",
    photo: unsplash("photo-1580618672591-eb180b1a973f"),
  },
  "data-ai": {
    name: "data & ai",
    photo: unsplash("photo-1551288049-bebda4e38f71"),
  },
  design: {
    name: "design",
    photo: unsplash("photo-1572044162444-ad60f128bdea"),
  },
  finance: {
    name: "finance",
    photo: unsplash("photo-1772588627327-1eeddcf73c11"),
  },
  "foreign-jobs": {
    name: "foreign jobs",
    photo: unsplash("photo-1687992193298-af75164a10bd"),
  },
  hr: {
    name: "human resources",
    photo: unsplash("photo-1686771416282-3888ddaf249b"),
  },
  marketing: {
    name: "marketing",
    photo: unsplash("photo-1522071820081-009f0129c71c"),
  },
  operations: {
    name: "operations",
    photo: unsplash("photo-1761195696590-3490ea770aa1"),
  },
  product: {
    name: "product",
    photo: unsplash("photo-1557804506-669a67965ba0"),
  },
  security: {
    name: "security",
    photo: unsplash("photo-1485230405346-71acb9518d9c"),
  },
  support: {
    name: "customer support",
    photo: unsplash("photo-1766066014237-00645c74e9c6"),
  },
};

const PHOTO_BY_NAME = new Map(
  Object.values(CATEGORY_PHOTOS).map((c) => [c.name, c.photo]),
);

/**
 * The photo for a category card: the CMS banner when the team set one,
 * otherwise the category's own photo, otherwise a keyword match, otherwise
 * null.
 */
export function categoryImage(category: JobCategory): string | null {
  if (category.bannerUrl) return category.bannerUrl;
  return (
    CATEGORY_PHOTOS[category.slug]?.photo ??
    tradePhoto(`${category.slug} ${category.name}`)
  );
}

/**
 * The stock trade photo for free text naming a category (a job's
 * category name, say) — the same rules as the category cards, and the
 * twin of the app's `categoryPhoto` (lib/features/jobs/presentation).
 */
export function tradePhoto(text: string | null | undefined): string | null {
  if (!text) return null;
  const own = PHOTO_BY_NAME.get(text.trim().toLowerCase());
  if (own) return own;
  const haystack = withoutApostrophes(text);
  for (const rule of PHOTO_RULES) {
    if (rule.match.some((kw) => haystack.includes(withoutApostrophes(kw))))
      return `/images/jobs/${rule.photo}.webp`;
  }
  return null;
}
