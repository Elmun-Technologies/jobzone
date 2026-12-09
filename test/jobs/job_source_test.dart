import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/domain/job_source.dart';

void main() {
  group('imported vacancy (0107)', () {
    test('job_feed source columns make an imported job', () {
      final job = Job.fromMap({
        'id': 'j1',
        'title': 'Kassir',
        'company_id': 'c1',
        'company_name': 'Korzinka',
        'source_name': 'Ish Toshkent',
        'source_url': 'https://t.me/ish_toshkent/41',
        'source_contact': '@hr_korzinka',
      });
      expect(job.isImported, isTrue);
      expect(job.sourceName, 'Ish Toshkent');
      expect(job.sourceContact, '@hr_korzinka');

      final own = Job.fromMap({
        'id': 'j2',
        'title': 'Sotuvchi',
        'company_id': 'c2',
        'company_name': 'Co',
      });
      expect(own.isImported, isFalse);
    });

    test('an employer @username becomes a t.me link, nothing else does', () {
      expect(
        telegramContactUri('@hr_korzinka').toString(),
        'https://t.me/hr_korzinka',
      );
      expect(
        telegramContactUri('hr_korzinka').toString(),
        'https://t.me/hr_korzinka',
      );
      expect(telegramContactUri('+998901112233'), isNull);
      expect(telegramContactUri('@a b'), isNull);
      expect(telegramContactUri(null), isNull);
    });

    test('only http(s) source links leave the app', () {
      expect(
        safeSourceUri('https://t.me/ish/41').toString(),
        'https://t.me/ish/41',
      );
      expect(safeSourceUri('javascript:alert(1)'), isNull);
      expect(safeSourceUri('ftp://x'), isNull);
      expect(safeSourceUri(null), isNull);
    });
  });
}
