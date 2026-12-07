import 'package:flutter_test/flutter_test.dart';

import 'package:jobzone/core/utils/figures.dart';

const nb = ' ';

void main() {
  test('binds digit groups and the currency, leaves the range break', () {
    expect(
      keepFiguresTogether("6 000 000 - 8 000 000 soʻm"),
      "6${nb}000${nb}000 - 8${nb}000${nb}000${nb}soʻm",
    );
  });

  test('keeps a period suffix breakable after the slash', () {
    expect(
      keepFiguresTogether("150 000 soʻm / kun"),
      "150${nb}000${nb}soʻm / kun",
    );
  });

  test('leaves text without figures alone', () {
    expect(keepFiguresTogether('Kelishiladi'), 'Kelishiladi');
  });
}
