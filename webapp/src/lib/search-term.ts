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
