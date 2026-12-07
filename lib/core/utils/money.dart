import 'package:intl/intl.dart';

/// Money words in the reader's language — the Dart twin of the web's
/// `uzsLabel` / `mlnLabel` (`webapp/src/lib/format.ts`).
///
/// Follows `Intl.defaultLocale`, which the app root keeps on the in-app
/// language (lib/app/app.dart), the same way every DateFormat does. A Russian
/// reader used to see "so'm" and "mln" — Uzbek words in a Russian sentence.

String _lang([String? locale]) {
  // Not Intl.getCurrentLocale(): with no default set (tests, the first frame)
  // that answers the system's en_US. Uzbek is the product's first language.
  final l = locale ?? Intl.defaultLocale ?? 'uz';
  return l.split(RegExp('[_-]')).first.toLowerCase();
}

/// "so'm" (uz), "сум" (ru), "UZS" (en).
String uzsLabel([String? locale]) => switch (_lang(locale)) {
  'ru' => 'сум',
  'en' => 'UZS',
  _ => "so'm",
};

/// "mln" (uz, en), "млн" (ru).
String mlnLabel([String? locale]) => _lang(locale) == 'ru' ? 'млн' : 'mln';

/// "4,2" (uz, ru) / "4.2" (en): one decimal below ten million, whole above.
String compactMillions(num v, [String? locale]) {
  final m = v / 1000000;
  final s = v % 1000000 == 0
      ? m.toStringAsFixed(0)
      : (m < 10 ? m.toStringAsFixed(1) : m.round().toString());
  return _lang(locale) == 'en' ? s : s.replaceAll('.', ',');
}

/// Space-grouped digits: 2500000 → "2 500 000".
String groupDigits(num v) => v.round().toString().replaceAllMapped(
  RegExp(r'\B(?=(\d{3})+(?!\d))'),
  (_) => ' ',
);
