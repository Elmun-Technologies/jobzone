import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:jobzone/app/app.dart';
import 'package:jobzone/app/router/app_router.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/features/jobs/application/jobs_providers.dart';
import 'package:jobzone/features/jobs/data/mock_jobs.dart';

/// A vacancy imported from a public source (0109) is applied for at its
/// source: the page offers the employer's Telegram and the original post,
/// never the apply form.
void main() {
  final imported = mockJobs.first.copyWith(
    id: 'imported-1',
    sourceName: 'Ish Toshkent',
    sourceUrl: 'https://t.me/ish_toshkent/41',
    sourceContact: '@hr_korzinka',
  );

  Future<GoRouter> boot(WidgetTester tester) async {
    SharedPreferences.setMockInitialValues({CacheKeys.locale: 'uz'});
    final prefs = await SharedPreferences.getInstance();
    final container = ProviderContainer(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
        jobByIdProvider('imported-1').overrideWith((ref) async => imported),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const YollaApp()),
    );
    await tester.pump(const Duration(milliseconds: 100));
    return container.read(goRouterProvider);
  }

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
  }

  testWidgets('details: Telegram and source instead of apply', (tester) async {
    final router = await boot(tester);
    router.go('/jobs/imported-1');
    await settle(tester);

    expect(find.text('Telegramda yozish'), findsOneWidget);
    expect(find.text('Ariza topshirish'), findsNothing);
    // The note sits in the scrolling body, below the fold of the test screen.
    expect(
      find.textContaining('«Ish Toshkent»', skipOffstage: false),
      findsOneWidget,
    );
  });

  testWidgets('apply route explains instead of showing a form', (tester) async {
    final router = await boot(tester);
    router.go('/jobs/imported-1/apply');
    await settle(tester);

    expect(find.textContaining('«Ish Toshkent»'), findsOneWidget);
    expect(find.byType(TextField), findsNothing);
  });
}
