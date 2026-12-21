import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/supabase/supabase_providers.dart';
import 'package:jobzone/features/hiring/journeys.dart';
import 'package:jobzone/features/hiring/plan_hint.dart';
import 'package:jobzone/features/hiring/terms.dart';
import 'package:jobzone/features/subscriptions/domain/subscription_plan.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

void main() {
  const before = '2021-01-01T14:00:00Z';
  const after = '2099-01-01T14:00:00Z';
  const application = {
    'application_id': 'a',
    'title': 'UI',
    'participant': 'Test',
    'applied_at': before,
  };
  const shift = {
    'id': 's',
    'title': 'Sotuvchi',
    'fixed_pay': 150000,
    'currency': 'UZS',
    'address_text': 'Buxoro',
    'shift_start': before,
    'shift_end': before,
    'shift_pay_at': before,
    'remaining': 2,
  };
  Future<void> show(
    WidgetTester tester,
    Journey page,
    RowData row, {
    String? uid = 'tester',
  }) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          currentUserIdProvider.overrideWithValue(uid),
          journeyRows(page).overrideWith((ref) async => [row]),
          journeyRows(Journey.tomorrow).overrideWith((ref) async => []),
        ],
        child: MaterialApp(
          locale: const Locale('uz'),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: JourneyPage(page),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('employer can open the overdue interview form', (tester) async {
    await show(tester, Journey.employer, {...application, 'overdue': true});
    expect(find.text('48 soatdan oshdi'), findsOneWidget);
    await tester.tap(find.text('Vaqt taklif qilish'));
    await tester.pumpAndSettle();
    expect(find.text('Vaqt taklif qilish 2'), findsOneWidget);
  });
  testWidgets('candidate sees only future slot actions in Tashkent time', (
    tester,
  ) async {
    await show(tester, Journey.applicant, {
      ...application,
      'state': 'offered',
      'slots': [before, after],
    });
    expect(find.textContaining('Tanlash ·'), findsOneWidget);
    expect(find.textContaining('2099 · 19:00'), findsOneWidget);
  });
  testWidgets('public shift board switches days without signing in', (
    tester,
  ) async {
    await show(tester, Journey.shifts, shift, uid: null);
    expect(find.textContaining('Buxoro'), findsOneWidget);
    await tester.tap(find.text('Ertaga'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Buxoro'), findsNothing);
    expect(find.textContaining('bo‘sh smena'), findsOneWidget);
  });
  testWidgets('only participant can acknowledge or dispute overdue pay', (
    tester,
  ) async {
    await show(tester, Journey.applicant, {...shift, 'state': 'finished'});
    expect(find.text('Haqni oldim'), findsOneWidget);
    await tester.tap(find.textContaining('Pulni olmadim'));
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsOneWidget);
  });
  testWidgets('completed lesson shows the private certificate id', (
    tester,
  ) async {
    await show(tester, Journey.learn, {
      'course': 'spreadsheet',
      'id': 'demo-id',
      'completed_at': before,
    });
    expect(find.text('demo-id'), findsOneWidget);
  });
  testWidgets('signed out users do not see cached inbox data', (tester) async {
    await show(tester, Journey.applicant, application, uid: null);
    expect(find.textContaining('Test'), findsNothing);
  });
  test('Tashkent day rolls over at 19 UTC', () {
    final t = DateTime.utc(2026, 12, 31, 19);
    expect(shiftDay(t, 0), t);
    expect(shiftDay(t.subtract(const Duration(seconds: 1)), 1), t);
  });
  test('guaranteed pay, bonus and shift deadline round trip', () {
    final t = DateTime.utc(2030);
    final terms = ListingTerms(
      guaranteed: true,
      start: t,
      end: t.add(const Duration(hours: 8)),
      payAt: t.add(const Duration(hours: 10)),
      places: 1,
    );
    final raw = terms.write(150, 220);
    expect(raw['fixed_pay'], 150);
    expect(raw['bonus_cap'], 70);
    bool valid(RowData fields) => ListingTerms.read(fields).valid(
      min: 150,
      max: 220,
      address: 'Buxoro',
      shift: true,
      now: t.subtract(const Duration(minutes: 1)),
    );
    expect(valid(raw), isTrue);
    expect(valid({...raw, 'shift_pay_at': before}), isFalse);
    expect(valid({...raw, 'shift_places': 501}), isFalse);
    expect(valid({...raw, 'fixed_pay': null}), isFalse);
  });
  test(
    'plan suggestion respects real referral allowance and unlimited plans',
    () {
      SubscriptionPlan plan(int n) => SubscriptionPlan(
        code: 'p$n',
        audience: PlanAudience.seeker,
        rank: n,
        name: 'test',
        priceUzs: n,
        entitlements: {'saved_searches': n},
      );
      Advice? when(int quota) => planAdvice(
        [plan(2), plan(3), plan(5)],
        'p2',
        {'saved_searches': 2, 'quota': quota},
      );
      expect(when(2)?.plan.code, 'p3');
      expect(when(3), isNull);
      expect(when(-1), isNull);
    },
  );
}
