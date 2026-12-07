import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/config/env.dart';
import 'package:jobzone/core/utils/web_links.dart';

void main() {
  test('a copied job link opens the page in the app language', () {
    expect(jobWebUrl('j1', 'ru'), '${Env.webBaseUrl}/ru/jobs/j1');
    expect(jobWebUrl('j1', 'en'), '${Env.webBaseUrl}/en/jobs/j1');
    expect(jobWebUrl('j1', 'uz'), '${Env.webBaseUrl}/uz/jobs/j1');
  });

  test('a language the web has no page for falls back to Uzbek', () {
    expect(jobWebUrl('j1', 'de'), '${Env.webBaseUrl}/uz/jobs/j1');
  });
}
