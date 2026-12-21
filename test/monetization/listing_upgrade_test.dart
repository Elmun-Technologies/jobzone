import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/employer/data/employer_jobs_repository.dart';
import 'package:jobzone/features/employer/data/wallet_repository.dart';
import 'package:jobzone/features/employer/domain/wallet.dart';
import 'package:jobzone/features/employer/presentation/jobs/my_jobs_page.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/monetization/data/monetization_repository.dart';
import 'package:jobzone/features/monetization/domain/listing_tier.dart';
import 'package:jobzone/features/monetization/domain/listing_upgrade.dart';
import 'package:jobzone/features/monetization/domain/promotion.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

const _job = Job(
  id: 'job1',
  title: 'Barista',
  companyId: 'co',
  companyName: 'Coffee',
);
const _products = [
  PromotionProduct(
    code: 'tier_standard',
    name: 'Standard',
    kind: 'tier',
    priceUzs: 39900,
  ),
  PromotionProduct(
    code: 'tier_brand',
    name: 'Brand',
    kind: 'tier',
    priceUzs: 79900,
  ),
  PromotionProduct(
    code: 'tier_premium',
    name: 'Premium',
    kind: 'tier',
    priceUzs: 99900,
  ),
];

class _Jobs extends EmployerJobsRepository {
  _Jobs(super.ref, this.available);
  final bool available;

  @override
  Future<bool> canUpgradeListing(String jobId) async => available;
}

class _Purchases extends MonetizationRepository {
  _Purchases(super.ref);

  final purchases = <(String, String, num?)>[];

  @override
  Future<PromotionOrder> purchase({
    required String jobId,
    required String productCode,
    num? expectedPriceUzs,
  }) async {
    purchases.add((jobId, productCode, expectedPriceUzs));
    return PromotionOrder(
      id: 'order1',
      jobId: jobId,
      productCode: productCode,
      amountUzs: expectedPriceUzs!,
      status: 'paid',
      createdAt: DateTime.now(),
    );
  }
}

Future<_Purchases> _openJobsMenu(
  WidgetTester tester, {
  required bool enabled,
  bool available = true,
}) async {
  final container = ProviderContainer(
    overrides: [
      myJobsProvider(
        null,
      ).overrideWith((_) async => [_job.copyWith(boostKind: 'brand')]),
      listingPaymentRequiredProvider.overrideWith((_) async => enabled),
      employerJobsRepositoryProvider.overrideWith(
        (ref) => _Jobs(ref, available),
      ),
      promotionProductsProvider.overrideWith((_) async => _products),
      walletProvider.overrideWith(
        (_) async => const Wallet(balanceUzs: 150000),
      ),
      monetizationRepositoryProvider.overrideWith(_Purchases.new),
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: AppTheme.light(),
        locale: const Locale('en'),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: const MyJobsPage(),
      ),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.byIcon(Icons.more_vert_rounded));
  await tester.pumpAndSettle();
  return container.read(monetizationRepositoryProvider) as _Purchases;
}

void main() {
  test(
    'only active, paid, strictly higher tiers are purchasable on a live job',
    () {
      List<ListingTier> options(
        Job job, {
        bool gateway = true,
        int balance = 0,
      }) => listingUpgrades(
        job: job,
        catalog: _products,
        hasGateway: gateway,
        walletBalance: balance,
      ).map((t) => t.tier).toList();
      expect(options(_job), [ListingTier.brand, ListingTier.premium]);
      expect(options(_job.copyWith(boostKind: 'brand')), [ListingTier.premium]);
      expect(options(_job.copyWith(boostKind: 'premium')), isEmpty);
      for (final status in ['blocked', 'closed', 'draft', 'expired']) {
        expect(options(_job.copyWith(status: status)), isEmpty);
      }
      expect(options(_job.copyWith(expiresAt: DateTime.utc(2000))), isEmpty);
      expect(options(_job, gateway: false), isEmpty);
      expect(options(_job, gateway: false, balance: 79900), [
        ListingTier.brand,
      ]);
      expect(
        listingUpgrades(
          job: _job,
          catalog: const [
            PromotionProduct(
              code: 'tier_brand',
              name: 'Brand',
              kind: 'tier',
              priceUzs: 79900,
              isActive: false,
            ),
            PromotionProduct(
              code: 'tier_premium',
              name: 'Premium',
              kind: 'tier',
              priceUzs: 0,
            ),
          ],
          hasGateway: true,
          walletBalance: 150000,
        ),
        isEmpty,
      );
    },
  );

  testWidgets('free-listing mode hides paid upgrades', (tester) async {
    await _openJobsMenu(tester, enabled: false);
    expect(find.text('Promote'), findsNothing);
  });

  testWidgets('Brand upgrades to Premium through Hamyon from My jobs', (
    tester,
  ) async {
    final repo = await _openJobsMenu(tester, enabled: true);
    await tester.tap(find.text('Promote'));
    await tester.pumpAndSettle();
    expect(find.text('Standard'), findsNothing);
    expect(find.text('Brand'), findsNothing);
    expect(find.text('Premium'), findsOneWidget);
    await tester.tap(find.text('Pay from wallet'));
    await tester.pumpAndSettle();
    expect(repo.purchases, [('job1', 'tier_premium', 99900)]);
    expect(find.text('Promotion activated'), findsOneWidget);
    expect(find.text('Vacancy published!'), findsNothing);
  });

  testWidgets('stale menu cannot publish or charge a withdrawn job', (
    tester,
  ) async {
    final repo = await _openJobsMenu(tester, enabled: true, available: false);
    await tester.tap(find.text('Promote'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pay from wallet'));
    await tester.pumpAndSettle();
    expect(repo.purchases, isEmpty);
    expect(find.text('Promotion activated'), findsNothing);
    expect(find.byType(MyJobsPage), findsOneWidget);
  });
}
