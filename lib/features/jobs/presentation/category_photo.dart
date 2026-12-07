import '../../../core/utils/search_term.dart';

/// A real photo per trade for category cards — the Dart twin of the web's
/// `PHOTO_RULES` (`webapp/src/lib/categories-meta.ts`), keyword-matched on
/// the category's name the same way and pointing at the same licensed stock
/// files (copied, downsized, into `assets/images/jobs/`). Unmatched trades get
/// no photo and the card renders as a plain charcoal tile, never an
/// unrelated image.
String? categoryPhoto(String name) {
  final hay = withoutApostrophes(name);
  for (final (keys, photo) in _rules) {
    if (keys.any((k) => hay.contains(withoutApostrophes(k)))) {
      return 'assets/images/jobs/$photo.webp';
    }
  }
  return null;
}

const _rules = <(List<String>, String)>[
  (['haydovchi', 'driver', 'shofyor', 'transport', 'taksi', 'avto'], 'truck'),
  (['kuryer', 'courier', 'yetkaz', 'delivery', 'dostav'], 'courier'),
  (['ombor', 'logistika', 'warehouse', 'sklad', 'yuk'], 'warehouse2'),
  (['restoran', 'horeca', 'kafe', 'cafe', 'oshxona', 'oshpaz'], 'chef'),
  (['qurilish', "ta'mir", 'tamir', 'construction', 'remont'], 'construction'),
  (['tozalash', 'cleaning', 'klining', 'farrosh'], 'cleaning'),
  (['tibbiyot', 'tibbiy', 'medical', 'health', 'shifo', 'farma'], 'nurse'),
  (['sotuv', 'savdo', 'retail', 'sales', 'kassir', "do'kon"], 'cashier'),
  (
    [
      'ishlab chiqarish',
      'production',
      'zavod',
      'factory',
      'elektr',
      'texnik',
      'usta',
      'servis',
    ],
    'electrician',
  ),
];
