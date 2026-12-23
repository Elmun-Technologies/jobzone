import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/domain/job_source.dart';

void main() {
  group('imported vacancy (0110)', () {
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
      expect(job.sourceUrl, 'https://t.me/ish_toshkent/41');
      expect(job.sourceContact, '@hr_korzinka');

      final own = Job.fromMap({
        'id': 'j2',
        'title': 'Sotuvchi',
        'company_id': 'c2',
        'company_name': 'Co',
      });
      expect(own.isImported, isFalse);
    });

    test('a phone becomes a dialer link however the advert writes it', () {
      String? tel(String? phone) => phoneContactUri(phone)?.toString();
      expect(tel('+998901234567'), 'tel:+998901234567');
      expect(tel('90 123-45-67'), 'tel:+998901234567');
      expect(tel('998 90 123 45 67'), 'tel:+998901234567');
      expect(
        tel('+998 (90) 123-45-67, +998 91 765 43 21'),
        'tel:+998901234567',
      );
      expect(tel('1221'), 'tel:1221');
      expect(tel('+7 912 345 67 89'), 'tel:+79123456789');
      expect(tel('yozing'), isNull);
      expect(tel(''), isNull);
      expect(tel(null), isNull);
    });

    test('a phone reads in groups', () {
      expect(
        readablePhone(phoneContactUri('+998901234567')!),
        '+998 90 123 45 67',
      );
      expect(readablePhone(phoneContactUri('1221')!), '1221');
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
      expect(telegramContactUri('https://t.me/ish_toshkent/41'), isNull);
    });
  });
}
