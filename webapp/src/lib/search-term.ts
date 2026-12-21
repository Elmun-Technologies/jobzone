/**
 * Every way a person (or a keyboard) writes the Uzbek apostrophe: the ASCII
 * one most phones type, the curly quotes autocorrect swaps in, the backtick,
 * and the two letters the orthography actually uses — ʻ (U+02BB, after o/g)
 * and ʼ (U+02BC, the tutuq belgisi). Copy written in the app uses the proper
 * letters, older postings and most typed queries the ASCII one, so a search
 * has to treat them all as one character.
 */
const APOSTROPHES = /['‘’ʻʼ`´]/g;

/**
 * A raw search box value made safe to splice into a PostgREST `ilike`
 * pattern, inside or outside an `.or(...)` string:
 * - the or() grammar's metacharacters (`,` `(` `)` `:`), ilike's own
 *   wildcards (`*` `%`) and the escape `\` become spaces, so a term can never
 *   add a filter condition or widen the match on its own;
 * - every apostrophe variant becomes `_`, ilike's any-one-character wildcard,
 *   so "o'qituvchi" finds "oʻqituvchi" and the other way round.
 * A literal `_` typed by the person keeps its wildcard meaning, which only
 * ever widens a match by one character.
 */
export function ilikeSearchTerm(raw: string): string {
  const term = apostrophesAsWildcard(raw.replace(/[,()*%\\:]/g, " ").trim());
  // Nothing but wildcards and blanks left (a lone apostrophe, say): no term,
  // rather than a pattern that matches every vacancy.
  return /[^_\s]/.test(term) ? term : "";
}

/**
 * Only the apostrophe step of {@link ilikeSearchTerm}, for a pattern that is
 * already escaped some other way (a plain `.ilike()` call whose `%`/`_`/`\`
 * were backslash-escaped first). Run it AFTER that escaping, or the `_` it
 * writes gets escaped back into a literal underscore.
 */
export function apostrophesAsWildcard(term: string): string {
  return term.replace(APOSTROPHES, "_");
}

/**
 * Lower-cased, with every apostrophe variant dropped — for matching a name
 * against keywords in code ("oʻqituvchi", "o'qituvchi" and "oqituvchi" are
 * all "oqituvchi"). Twin of the app's `withoutApostrophes`.
 */
export function withoutApostrophes(text: string): string {
  return text.toLowerCase().replace(APOSTROPHES, "");
}

/** Match 0130's fold_job_search and Flutter's foldJobSearch. This is
 * transliteration for substring search, not a language translation. */
const cyrillic: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "yo",
  ж: "j",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "x",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "shch",
  ъ: "",
  ы: "i",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
  ў: "o",
  қ: "q",
  ғ: "g",
  ҳ: "h",
};

export function foldJobSearch(text: string): string {
  return withoutApostrophes(text)
    .replace(/[ʹ′＇]/g, "")
    .replace(/[а-яёўқғҳ]/g, (c) => cyrillic[c])
    .replace(/\bye/g, "e");
}

/** Bound the request even for pasted text and repeated terms. The saved
 * search trigger accepts 120 characters. Keep programming names C++ / C#. */
export function jobSearchWords(raw: string): string[] {
  const words = new Set<string>();
  // No more than 120 Unicode code points (at most 240 UTF-16 units).
  const query = Array.from(raw.slice(0, 240)).slice(0, 120).join("");
  for (const token of foldJobSearch(query).match(/[a-z0-9+#%_]+/g) ?? []) {
    if (/[a-z0-9]/.test(token)) words.add(token);
    if (words.size === 8) break;
  }
  return [...words];
}

/** Single value for .like(), never interpolated into .or() grammar. */
export function jobSearchPattern(word: string): string {
  return `%${word.replace(/[%_]/g, "\\$&")}%`;
}
