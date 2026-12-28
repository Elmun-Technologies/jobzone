import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/channels/data/telegram_channels_repository.dart';
import 'package:jobzone/features/channels/presentation/telegram_channels_page.dart';
import 'package:jobzone/features/notifications/data/telegram_repository.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

Widget _app(List<TelegramChannel> channels, {String bot = ''}) => ProviderScope(
  overrides: [
    telegramChannelsProvider.overrideWith((ref) async => channels),
    telegramBotUsernameProvider.overrideWith((ref) async => bot),
  ],
  child: MaterialApp(
    theme: AppTheme.light(),
    locale: const Locale('en'),
    supportedLocales: AppLocalizations.supportedLocales,
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    home: const TelegramChannelsPage(),
  ),
);

void main() {
  testWidgets('groups real channels into main, trade and region', (
    tester,
  ) async {
    // Tall enough for every section at once: the list builds what is in view.
    tester.view.physicalSize = const Size(1200, 6000);
    addTearDown(tester.view.resetPhysicalSize);
    await tester.pumpWidget(
      _app([
        TelegramChannel.fromRow({
          'id': '1',
          'chat_id': '@yolla_ish',
          'title': 'Yolla jobs',
        })!,
        TelegramChannel.fromRow({
          'id': '2',
          'category_id': 'c',
          'chat_id': '@yolla_ombor',
          'title': 'Warehouse jobs',
          'job_categories': {'name': 'Warehouse'},
        })!,
        TelegramChannel.fromRow({
          'id': '3',
          'region': 'Samarqand',
          'chat_id': '@yolla_samarqand',
          'title': 'Samarqand jobs',
        })!,
        TelegramChannel.fromRow({
          'id': '4',
          'chat_id': '@yolla_kunlik',
          'title': 'Yolla daily',
          'daily': true,
        })!,
      ]),
    );
    await tester.pumpAndSettle();

    expect(find.text('Join the main channel'), findsOneWidget);
    expect(find.text('Main channel'), findsOneWidget);
    expect(find.text('Daily work'), findsOneWidget);
    expect(find.text('Yolla daily'), findsOneWidget);
    expect(find.text('Trade channels'), findsOneWidget);
    expect(find.text('Warehouse jobs'), findsOneWidget);
    expect(find.text('Region channels'), findsOneWidget);
    expect(find.text('Samarqand jobs'), findsOneWidget);
  });

  testWidgets('with no channels it says so and offers no join button', (
    tester,
  ) async {
    await tester.pumpWidget(_app(const []));
    await tester.pumpAndSettle();

    expect(find.text('No active channels yet'), findsOneWidget);
    expect(find.text('Join the main channel'), findsNothing);
    expect(find.text('Trade channels'), findsNothing);
    // No bot username on the server: no bot button.
    expect(find.text('Open the bot'), findsNothing);
  });

  testWidgets('the bot button appears once the server knows the bot', (
    tester,
  ) async {
    await tester.pumpWidget(_app(const [], bot: 'Yollla_bot'));
    await tester.pumpAndSettle();
    expect(find.text('Open the bot'), findsOneWidget);
  });
}
