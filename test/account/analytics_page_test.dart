import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/account/data/candidate_analytics.dart';
import 'package:jobzone/features/account/domain/application_activity.dart';
import 'package:jobzone/features/account/presentation/analytics_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:jobzone/shared/enums/enums.dart';

Widget _host(
  Future<List<ApplicationActivity>> Function() activity, {
  Future<int> Function()? views,
  String locale = 'en',
}) => ProviderScope(
  retry: (_, _) => null,
  overrides: [
    candidateActivityProvider.overrideWith((ref) => activity()),
    candidateViewCountProvider.overrideWith(
      (ref) => views?.call() ?? Future.value(12),
    ),
  ],
  child: MaterialApp(
    theme: AppTheme.light(),
    locale: Locale(locale),
    supportedLocales: AppLocalizations.supportedLocales,
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    home: const AnalyticsPage(),
  ),
);

void main() {
  test('the first local day is included even across a year boundary', () {
    final start = DateTime(2025, 12, 30);
    final rows = [
      (appliedAt: start.toUtc(), status: ApplicationStatus.hired),
      (
        appliedAt: start.subtract(const Duration(seconds: 1)),
        status: ApplicationStatus.withdrawn,
      ),
      (appliedAt: DateTime(2026, 1, 5), status: ApplicationStatus.hired),
    ];
    final now = DateTime(2026, 1, 5, 23);
    expect(applicationCounts(rows, now: now, days: 7), {
      ApplicationStatus.hired: 2,
    });
    expect(applicationCounts(rows, now: now), {
      ApplicationStatus.hired: 2,
      ApplicationStatus.withdrawn: 1,
    });
  });

  test('future local dates are outside the current period', () {
    expect(
      applicationCounts(
        [(appliedAt: DateTime(2026, 1, 6), status: ApplicationStatus.offer)],
        now: DateTime(2026, 1, 5, 23),
        days: 7,
      ),
      isEmpty,
    );
  });

  testWidgets('filtering applications leaves the 30-day viewer count alone', (
    tester,
  ) async {
    final now = DateTime.now();
    await tester.pumpWidget(
      _host(
        () async => [
          (appliedAt: now, status: ApplicationStatus.interview),
          (
            appliedAt: now.subtract(const Duration(days: 15)),
            status: ApplicationStatus.offer,
          ),
          (
            appliedAt: now.subtract(const Duration(days: 45)),
            status: ApplicationStatus.offer,
          ),
        ],
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('3'), findsOneWidget);
    expect(find.text('2'), findsOneWidget);
    expect(find.text('Offer'), findsOneWidget);
    expect(find.text('Interview'), findsOneWidget);
    await tester.tap(find.text('7 days'));
    await tester.pumpAndSettle();
    expect(find.text('Offer'), findsNothing);
    expect(find.text('Interview'), findsOneWidget);
    expect(find.text('12'), findsOneWidget);
    expect(
      tester
          .widget<LinearProgressIndicator>(find.byType(LinearProgressIndicator))
          .value,
      1,
    );
    await tester.tap(find.text('30 days'));
    await tester.pumpAndSettle();
    expect(find.text('2'), findsOneWidget);
    expect(find.text('Offer'), findsOneWidget);
  });

  testWidgets('loading and failed reads do not look like empty activity', (
    tester,
  ) async {
    final pending = Completer<List<ApplicationActivity>>();
    var calls = 0;
    await tester.pumpWidget(
      _host(
        () => calls++ == 0
            ? pending.future
            : Future.value(<ApplicationActivity>[]),
      ),
    );
    await tester.pump();
    expect(find.byType(JzLoader), findsOneWidget);
    expect(find.text('No applications yet'), findsNothing);
    pending.completeError(StateError('offline'));
    await tester.pumpAndSettle();
    expect(find.text('12'), findsOneWidget);
    expect(find.text('No applications yet'), findsNothing);
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(find.text('No applications yet'), findsOneWidget);
    expect(calls, 2);
  });

  testWidgets('pull to refresh updates both independent metrics', (
    tester,
  ) async {
    var reads = 0;
    var viewers = 4;
    await tester.pumpWidget(
      _host(
        () async => [
          (
            appliedAt: DateTime.now(),
            status: ++reads == 1
                ? ApplicationStatus.submitted
                : ApplicationStatus.hired,
          ),
        ],
        views: () async => viewers,
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('4'), findsOneWidget);
    expect(find.text('Submitted'), findsOneWidget);
    viewers = 6;
    await tester.drag(find.byType(ListView), const Offset(0, 400));
    await tester.pumpAndSettle();
    expect(find.text('6'), findsOneWidget);
    expect(find.text('Hired'), findsOneWidget);
  });

  testWidgets('a viewer count failure does not hide application data', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(
        () async => [
          (appliedAt: DateTime.now(), status: ApplicationStatus.hired),
        ],
        views: () async => throw StateError('offline'),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Retry'), findsOneWidget);
    expect(find.text('Hired'), findsOneWidget);
  });

  for (final locale in ['uz', 'ru']) {
    testWidgets('large text on a narrow phone · $locale', (tester) async {
      tester.view.physicalSize = const Size(320, 568);
      tester.view.devicePixelRatio = 1;
      tester.platformDispatcher.textScaleFactorTestValue = 1.3;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.pumpWidget(
        _host(
          () async => [
            for (final status in ApplicationStatus.values)
              (appliedAt: DateTime.now(), status: status),
          ],
          locale: locale,
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.fling(find.byType(ListView), const Offset(0, -800), 1000);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
