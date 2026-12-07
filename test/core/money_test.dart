import 'package:flutter_test/flutter_test.dart';
import 'package:intl/intl.dart';
import 'package:jobzone/core/utils/money.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/monetization/domain/promotion.dart';

void main() {
  tearDown(() => Intl.defaultLocale = null);

  test('names the som in each language, Uzbek by default', () {
    expect(uzsLabel(), "soʻm");
    expect(uzsLabel('uz'), "soʻm");
    expect(uzsLabel('ru'), 'сум');
    expect(uzsLabel('ru_RU'), 'сум');
    expect(uzsLabel('en'), 'UZS');
    expect(mlnLabel('ru'), 'млн');
    expect(mlnLabel('uz'), 'mln');
  });

  test('compact millions use the locale decimal mark', () {
    expect(compactMillions(4200000, 'uz'), '4,2');
    expect(compactMillions(4200000, 'en'), '4.2');
    expect(compactMillions(4000000, 'ru'), '4');
    expect(compactMillions(12500000, 'ru'), '13');
  });

  test('salaries and amounts follow the in-app language', () {
    final job = Job.fromMap({
      'id': 'j',
      'title': 'Kassir',
      'salary_min': 4200000,
      'salary_max': 6000000,
      'currency': 'UZS',
    });
    Intl.defaultLocale = 'ru';
    expect(job.salaryText, '4 200 000 - 6 000 000 сум');
    expect(job.salaryPillText, '6 млн');
    expect(formatUzs(15000), '15 000 сум');
    Intl.defaultLocale = 'uz';
    expect(job.salaryText, "4 200 000 - 6 000 000 soʻm");
  });
}
