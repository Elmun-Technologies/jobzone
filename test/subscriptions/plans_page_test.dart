import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/employer/data/wallet_repository.dart';
import 'package:jobzone/features/employer/domain/wallet.dart';
import 'package:jobzone/features/subscriptions/data/subscription_repository.dart';
import 'package:jobzone/features/subscriptions/domain/plan_comparison.dart';
import 'package:jobzone/features/subscriptions/domain/subscription_plan.dart';
import 'package:jobzone/features/subscriptions/presentation/plan_checkout_page.dart';
import 'package:jobzone/features/subscriptions/presentation/plan_tier.dart';
import 'package:jobzone/features/subscriptions/presentation/plans_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

import 'plan_fixtures.dart';

MySubscription _mine(int index, {bool enabled = true, bool trial = false}) =>
    MySubscription.fromMap({
      ...kPlanRows[index],
      'plan_code': kPlanRows[index]['code'],
      'enabled': enabled,
    }, trialAvailable: trial);

Map<String, dynamic> _row() => {
  'code': 'TEAM20',
  'percent_off': 20,
  'plan_code': 'employer_start',
  'list_price': 100000,
  'amount': 80000,
  'valid_until': DateTime.now()
      .toUtc()
      .add(const Duration(days: 2))
      .toIso8601String(),
};

class _Repo implements SubscriptionRepository {
  final checked = <String>[];
  @override
  Future<PromoQuote> checkPromo(String planCode, String code) async {
    checked.add('$planCode/$code');
    if (code != 'TEAM20') throw StateError('promo_invalid');
    return PlanOffer.read(_row())!.quote;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Widget catalog({
  required MySubscription mine,
  String locale = 'en',
  List<PlanOffer> offers = const [],
  List<SubscriptionPlan>? plans,
  PlanAudience? view,
  SubscriptionRepository? repo,
}) {
  final audience = view ?? mine.audience;
  final router = GoRouter(
    routes: [
      for (final path in [Routes.explore, Routes.employerPostJob])
        GoRoute(
          path: path,
          builder: (_, s) => Scaffold(body: Text(s.uri.path)),
        ),
      GoRoute(
        path: '/',
        builder: (_, _) => PlansPage(audience: audience),
      ),
      GoRoute(
        path: '/employer/plans/:code',
        builder: (_, s) => PlanCheckoutPage(
          planCode: s.pathParameters['code']!,
          audience: PlanAudience.employer,
          initialPromo: s.extra as String?,
        ),
      ),
      GoRoute(
        path: '/plans/:code',
        builder: (_, s) => Scaffold(body: Text(s.uri.path)),
      ),
    ],
  );
  addTearDown(router.dispose);
  final previous = Intl.defaultLocale;
  Intl.defaultLocale = locale;
  addTearDown(() => Intl.defaultLocale = previous);
  return ProviderScope(
    overrides: [
      mySubscriptionProvider.overrideWith((ref) async => mine),
      subscriptionPlansProvider.overrideWith((ref) async => plans ?? kPlans),
      planOffersProvider.overrideWith((ref) async => offers),
      if (repo != null) subscriptionRepositoryProvider.overrideWithValue(repo),
      walletProvider.overrideWith(
        (ref) async => const Wallet(balanceUzs: 200000),
      ),
    ],
    child: MaterialApp.router(
      debugShowCheckedModeBanner: false,
      routerConfig: router,
      theme: AppTheme.light(),
      locale: Locale(locale),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
    ),
  );
}

void main() {
  test('only a real, unexpired offer matching the current price applies', () {
    final offer = PlanOffer.read(_row())!;
    expect(offer.appliesTo(kPlans[5], DateTime.now()), isTrue);
    expect(offer.appliesTo(kPlans[5], offer.validUntil), isFalse);
    expect(offer.appliesTo(kPlans[6], DateTime.now()), isFalse);
    expect(PlanOffer.read({..._row(), 'amount': 100000}), isNull);
    expect(PlanOffer.read({..._row(), 'percent_off': 100}), isNull);
    expect(PlanOffer.read({..._row(), 'valid_until': null}), isNull);
    expect(
      PlanOffer.read({
        ..._row(),
        'list_price': 120000,
      })!.appliesTo(kPlans[5], DateTime.now()),
      isFalse,
    );
  });

  test('next paid tier uses the actual entitlements of a retired plan', () {
    const active = MySubscription(
      planCode: 'retired',
      audience: PlanAudience.employer,
      rank: 1,
      name: 'Legacy',
      enabled: true,
      entitlements: {'candidate_contacts': 100, 'candidate_invites': 20},
    );
    final next = nextUpgrade(
      kPlans.reversed.toList(),
      active,
      aiEnabled: false,
    )!;
    expect(next.plan.code, 'employer_business');
    expect(next.gains.map((f) => f.key), isNot(contains('candidate_contacts')));
    expect(next.gains.map((f) => f.key), isNot(contains('ai_screening')));
    expect(next.current['candidate_invites']?.count, 20);
    expect(
      next.gains.firstWhere((f) => f.key == 'candidate_invites').count,
      50,
    );
    expect(nextUpgrade(kPlans, _mine(7), aiEnabled: true), isNull);
    expect(
      nextUpgrade(kPlans, _mine(0, enabled: false), aiEnabled: true),
      isNull,
    );
  });

  testWidgets('trial goes to the native seeker checkout with true plan term', (
    tester,
  ) async {
    final changed = SubscriptionPlan.fromMap({
      ...kPlanRows[1],
      'duration_days': 45,
      'trial_days': 5,
    });
    await tester.pumpWidget(
      catalog(mine: _mine(0, trial: true), plans: [kPlans.first, changed]),
    );
    await tester.pumpAndSettle();
    expect(find.text('/ 45 days'), findsWidgets);
    expect(find.text('≈ 556 UZS a day'), findsWidgets);
    expect(find.textContaining('Up to 2 → Unlimited'), findsOneWidget);
    expect(find.text('Current plan'), findsOneWidget);
    final action = find.text('Try 5 days free').first;
    await tester.ensureVisible(action);
    await tester.tap(action);
    await tester.pumpAndSettle();
    expect(find.text(Routes.planCheckout('seeker_start')), findsOneWidget);
  });

  testWidgets(
    'disabled sales show a preview without offers or payment actions',
    (tester) async {
      await tester.pumpWidget(
        catalog(
          mine: _mine(4, enabled: false, trial: true),
          offers: [PlanOffer.read(_row())!],
        ),
      );
      await tester.pumpAndSettle();
      expect(find.textContaining('Plans have not launched'), findsOneWidget);
      expect(find.byType(UpgradePanel), findsNothing);
      expect(find.text('20% off'), findsNothing);
      expect(find.byType(FilledButton), findsNothing);
    },
  );

  testWidgets('wrong audience cannot enter checkout', (tester) async {
    await tester.pumpWidget(
      catalog(mine: _mine(0, trial: true), view: PlanAudience.employer),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('not for your account'), findsOneWidget);
    expect(find.byType(FilledButton), findsNothing);
    expect(find.byType(OutlinedButton), findsNothing);
  });

  for (final (index, label, path) in [
    (0, 'Browse jobs', Routes.explore),
    (4, 'Post a Job', Routes.employerPostJob),
  ]) {
    testWidgets('Free keeps $label available when sales are disabled', (
      tester,
    ) async {
      await tester.pumpWidget(catalog(mine: _mine(index, enabled: false)));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text(label));
      await tester.tap(find.text(label));
      await tester.pumpAndSettle();
      expect(find.text(path), findsOneWidget);
    });
  }

  testWidgets('no trial for a paid account and no higher offer on Pro', (
    tester,
  ) async {
    await tester.pumpWidget(catalog(mine: _mine(3, trial: true)));
    await tester.pumpAndSettle();
    expect(find.byType(UpgradePanel), findsNothing);
    expect(find.text('Choose Pro'), findsNothing);
    expect(find.text('Try 7 days free'), findsNothing);
  });

  testWidgets(
    'the native checkout validates the public code and drops a stale price on edit',
    (tester) async {
      final repo = _Repo();
      await tester.pumpWidget(
        catalog(mine: _mine(4), repo: repo, offers: [PlanOffer.read(_row())!]),
      );
      await tester.pumpAndSettle();
      expect(find.text('20% off'), findsWidgets);
      expect(find.textContaining('Offer ends'), findsWidgets);
      final choose = find.text('Choose Start').first;
      await tester.ensureVisible(choose);
      await tester.tap(choose);
      await tester.pumpAndSettle();
      expect(repo.checked, ['employer_start/TEAM20']);
      expect(find.text('Pay 80 000 UZS'), findsOneWidget);
      await tester.ensureVisible(find.text('From Hamyon'));
      await tester.tap(find.text('From Hamyon'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(TextFormField));
      await tester.enterText(find.byType(TextFormField), 'DIFFERENT');
      await tester.pumpAndSettle();
      expect(find.text('Pay 80 000 UZS'), findsNothing);
      expect(find.textContaining('Apply the code'), findsOneWidget);
      expect(
        tester.widget<JzPrimaryButton>(find.byType(JzPrimaryButton)).onPressed,
        isNull,
      );
    },
  );

  for (final locale in ['uz', 'ru', 'en']) {
    testWidgets('narrow phone, large type and reduced motion · $locale', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(320, 568);
      tester.view.devicePixelRatio = 1;
      tester.platformDispatcher.textScaleFactorTestValue = 1.3;
      tester.binding.platformDispatcher.accessibilityFeaturesTestValue =
          const FakeAccessibilityFeatures(disableAnimations: true);
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      addTearDown(
        tester.platformDispatcher.clearAccessibilityFeaturesTestValue,
      );
      await tester.pumpWidget(catalog(locale: locale, mine: _mine(5)));
      await tester.pumpAndSettle();
      expect(find.byType(PlanTier), findsNWidgets(4));
      expect(tester.takeException(), isNull);
      await tester.fling(
        find.byType(SingleChildScrollView),
        const Offset(0, -1000),
        1500,
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
