import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/utils/search_term.dart';

void main() {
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
}
