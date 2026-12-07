/// Every way a person (or a keyboard) writes the Uzbek apostrophe: the ASCII
/// one most phones type, the curly quotes autocorrect swaps in, the backtick,
/// and the two letters the orthography actually uses — ʻ (U+02BB, after o/g)
/// and ʼ (U+02BC, the tutuq belgisi). Copy written in the app uses the proper
/// letters, older postings and most typed queries the ASCII one, so a search
/// has to treat them all as one character.
final _apostrophes = RegExp("['‘’ʻʼ`´]");

/// PostgREST's or() grammar (`,` `(` `)` `:`), ilike's own wildcards (`*`
/// `%`) and the escape `\`.
final _filterMeta = RegExp(r'[,()*%\\:]');

/// A raw search box value made safe to splice into a PostgREST `ilike`
/// pattern inside an `or(...)` string — the web twin is
/// `webapp/src/lib/search-term.ts`:
/// - filter metacharacters become spaces, so a term can never add a filter
///   condition or widen the match on its own;
/// - every apostrophe variant becomes `_`, ilike's any-one-character
///   wildcard, so "o'qituvchi" finds "oʻqituvchi" and the other way round.
///
/// A term with nothing but wildcards and blanks left (a lone apostrophe, say)
/// comes back empty, rather than as a pattern that matches every vacancy.
String ilikeSearchTerm(String raw) {
  final term = raw
      .replaceAll(_filterMeta, ' ')
      .trim()
      .replaceAll(_apostrophes, '_');
  return RegExp(r'[^_\s]').hasMatch(term) ? term : '';
}

/// Lower-cased, with every apostrophe variant dropped — for matching a name
/// against keywords in code ("oʻqituvchi", "o'qituvchi" and "oqituvchi" are
/// all "oqituvchi"). Twin of the web's `withoutApostrophes`.
String withoutApostrophes(String text) =>
    text.toLowerCase().replaceAll(_apostrophes, '');
