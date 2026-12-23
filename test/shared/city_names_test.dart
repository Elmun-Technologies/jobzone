import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/localization/generated/app_localizations_uz.dart';
import 'package:jobzone/shared/options/option_lists.dart';

void main() {
  test('the city filter finds vacancies written in Uzbek', () {
    // What the website and the imported adverts store for each choice.
    const stored = {
      'Tashkent': 'Toshkent',
      'Samarkand': 'Samarqand',
      'Bukhara': 'Buxoro',
      'Andijan': 'Andijon',
      'Namangan': 'Namangan',
      'Fergana': "Farg'ona",
      'Nukus': 'Nukus',
    };
    for (final city in cityOptions(AppLocalizationsUz()).keys) {
      expect(cityNames(city), containsAll([city, stored[city]]));
    }
    expect(cityNames('Tashkent'), contains('Toshkent shahri'));
    expect(cityNames('Tashkent'), isNot(contains('Toshkent viloyati')));
    expect(cityNames('Chilonzor'), ['Chilonzor']);
  });
}
