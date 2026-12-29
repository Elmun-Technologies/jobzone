import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/channels/data/telegram_channels_repository.dart';

void main() {
  group('TelegramChannel.fromRow', () {
    test('no category and no region is the main channel', () {
      final c = TelegramChannel.fromRow({
        'id': 'a',
        'category_id': null,
        'region': null,
        'chat_id': '@yolla_ish',
        'title': 'Yolla — ish',
      })!;
      expect(c.kind, TelegramChannelKind.main);
      expect(c.url, 'https://t.me/yolla_ish');
      expect(c.title, 'Yolla — ish');
    });

    test('a daily-work channel is not taken for the main one (0164)', () {
      TelegramChannel parse(String? region) => TelegramChannel.fromRow({
        'id': 'a',
        'category_id': null,
        'region': region,
        'chat_id': '@yolla_kunlik',
        'title': 'Yolla — Kunlik ishlar',
        'daily': true,
      })!;
      expect(parse(null).kind, TelegramChannelKind.daily);
      expect(parse('Samarqand').kind, TelegramChannelKind.daily);
    });

    test('a private channel opens by its invite link (0167)', () {
      TelegramChannel parse(Map<String, dynamic> more) =>
          TelegramChannel.fromRow({
            'id': 'a',
            'category_id': 'cat',
            'chat_id': '-1001',
            'title': 'Yolla — Sotuv',
            ...more,
          })!;
      const link = 'https://t.me/+AbCdEfGh1234';
      expect(parse({}).url, isNull);
      expect(parse({'invite_url': link}).url, link);
      expect(
        parse({'invite_url': 'https://evil.uz/+AbCdEfGh1234'}).url,
        isNull,
      );
      // A public handle wins.
      expect(
        parse({'invite_url': link, 'username': 'yolla_sotuv'}).url,
        'https://t.me/yolla_sotuv',
      );
    });

    test('category only is a trade channel, with the category name', () {
      final c = TelegramChannel.fromRow({
        'id': 'b',
        'category_id': 'cat',
        'region': null,
        'chat_id': '@yolla_ombor',
        'title': null,
        'job_categories': {'name': 'Ombor'},
      })!;
      expect(c.kind, TelegramChannelKind.trade);
      expect(c.categoryName, 'Ombor');
      // No title: the handle stands in.
      expect(c.title, '@yolla_ombor');
    });

    test('region only is a region channel; both is the pair', () {
      final region = TelegramChannel.fromRow({
        'id': 'c',
        'category_id': null,
        'region': 'Samarqand',
        'chat_id': '@yolla_samarqand',
        'title': 'Samarqand',
      })!;
      expect(region.kind, TelegramChannelKind.region);
      expect(region.region, 'Samarqand');
      final pair = TelegramChannel.fromRow({
        'id': 'd',
        'category_id': 'cat',
        'region': 'Samarqand',
        'chat_id': '@x',
        'title': 'X',
      })!;
      expect(pair.kind, TelegramChannelKind.pair);
    });

    test('a numeric chat id is never linked or shown', () {
      final titled = TelegramChannel.fromRow({
        'id': 'e',
        'category_id': null,
        'region': null,
        'chat_id': '-1001234567890',
        'title': 'Main',
      })!;
      expect(titled.handle, isNull);
      expect(titled.url, isNull);
      expect(
        TelegramChannel.fromRow({
          'id': 'f',
          'category_id': null,
          'region': null,
          'chat_id': '-1001234567890',
          'title': '',
        }),
        isNull,
      );
    });
    test('a self-registered channel links through its username (0108)', () {
      final c = TelegramChannel.fromRow({
        'id': 'g',
        'category_id': null,
        'region': 'Buxoro',
        'chat_id': '-1001234567890',
        'title': 'Buxoro ishlari',
        'username': 'buxoro_ish',
      })!;
      expect(c.handle, '@buxoro_ish');
      expect(c.url, 'https://t.me/buxoro_ish');
      // A username Telegram would not accept is not linked.
      final bad = TelegramChannel.fromRow({
        'id': 'h',
        'chat_id': '-1001234567890',
        'title': 'X',
        'username': 'a b',
      })!;
      expect(bad.handle, isNull);
      // A CMS @handle wins over the stored username.
      final cms = TelegramChannel.fromRow({
        'id': 'i',
        'chat_id': '@yolla_cms',
        'title': 'Y',
        'username': 'other_name',
      })!;
      expect(cms.handle, '@yolla_cms');
    });
  });
}
