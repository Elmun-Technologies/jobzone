import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/notifications/data/telegram_repository.dart';

void main() {
  // No Supabase env in tests → the repository simulates the link locally.
  test('startLink links offline; unlink clears it', () async {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    final repo = c.read(telegramRepositoryProvider);

    expect((await repo.status()).linked, isFalse);

    final token = await repo.startLink();
    expect(token, isNotEmpty);
    expect((await repo.status()).linked, isTrue);

    await repo.unlink();
    expect((await repo.status()).linked, isFalse);
  });

  test('offline, the bot username falls back to the build flag', () async {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    // No TELEGRAM_BOT define in tests: no bot.
    expect(await c.read(telegramBotUsernameProvider.future), '');
  });

  test('telegramBotUrl builds t.me links only for a valid username', () {
    expect(telegramBotUrl(''), isNull);
    expect(telegramBotUrl('bad name'), isNull);
    expect(telegramBotUrl('abc'), isNull);
    expect(telegramBotUrl('Yollla_bot'), 'https://t.me/Yollla_bot');
    expect(
      telegramBotUrl('Yollla_bot', start: 'a1b2'),
      'https://t.me/Yollla_bot?start=a1b2',
    );
  });
}
