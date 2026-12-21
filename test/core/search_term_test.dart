import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/utils/search_term.dart';
import 'package:jobzone/features/jobs/data/categories_repository.dart';
import 'package:jobzone/features/jobs/presentation/category_photo.dart';

void main() {
  test('keyword search aligns mixed Uzbek scripts with the SQL matcher', () {
    expect(
      foldJobSearch('Бошланғич ЎҚИТУВЧИ ҲАЙДОВЧИ Ёрдамчи етказиш'),
      foldJobSearch("Boshlang‘ich o'qituvchi haydovchi yordamchi yetkazish"),
    );
    expect(jobSearchWords('GʹISHT, ғишт O′rinbosar C++ C#'), [
      'gisht',
      'orinbosar',
      'c++',
      'c#',
    ]);
    expect(jobSearchPattern('100%_test'), r'%100\%\_test%');
    expect(jobSearchWords(" '%__ ,()*:\\ "), isEmpty);
    expect(jobSearchWords('one one 2 3 4 5 6 7 8 9'), hasLength(8));
    expect(jobSearchWords('${'x' * 120} b'), ['x' * 120]);
  });

  test('every apostrophe variant stands for the others', () {
    for (final q in [
      "o'qituvchi",
      'o‘qituvchi',
      'o’qituvchi',
      'oʻqituvchi',
      'o`qituvchi',
    ]) {
      expect(ilikeSearchTerm(q), 'o_qituvchi');
    }
    expect(ilikeSearchTerm("ta'mirlash"), 'ta_mirlash');
    expect(ilikeSearchTerm('taʼmirlash'), 'ta_mirlash');
  });

  test('strips the or() grammar and ilike wildcards', () {
    expect(ilikeSearchTerm(r'a,b(c)d*e%f\g:h'), 'a b c d e f g h');
    expect(ilikeSearchTerm('  haydovchi  '), 'haydovchi');
    expect(ilikeSearchTerm(',()'), '');
  });

  test('drops a term that would match everything', () {
    expect(ilikeSearchTerm("'"), '');
    expect(ilikeSearchTerm(' ʻ ’ '), '');
    expect(ilikeSearchTerm('_'), '');
  });

  test('leaves a plain term alone', () {
    expect(ilikeSearchTerm('Сварщик'), 'Сварщик');
  });

  test('category names match their keywords whatever the apostrophe', () {
    expect(withoutApostrophes('Oʻqituvchi'), 'oqituvchi');
    expect(withoutApostrophes("O'qituvchi"), 'oqituvchi');
    // A CMS name written with the proper letter still finds its trade.
    expect(JobCategory.emojiFor('Oʻqituvchilar'), '📚');
    expect(JobCategory.emojiFor('Taʼlim'), '📚');
    expect(categoryPhoto('Doʻkon'), contains('cashier'));
    expect(categoryPhoto("Do'kon"), contains('cashier'));
  });
}
