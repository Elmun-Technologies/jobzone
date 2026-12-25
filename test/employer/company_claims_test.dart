import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/companies/domain/company.dart';
import 'package:jobzone/features/employer/data/company_admin_repository.dart';
import 'package:jobzone/features/employer/data/company_claims.dart';
import 'package:jobzone/features/employer/presentation/onboarding/company_claim_offer.dart';
import 'package:jobzone/features/employer/presentation/onboarding/create_company_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

const _match = ClaimCompany(
  id: 'company',
  name: 'Elmun',
  claimable: true,
  exact: true,
);
CompanyClaim _claim(ClaimStatus status) => CompanyClaim(
  id: 'a',
  companyId: 'company',
  name: 'Elmun',
  status: status,
  reason: status == ClaimStatus.rejected
      ? 'Please provide the official website.'
      : null,
);

class _Claims implements CompanyClaims {
  CompanyClaim? current;
  List<String>? submitted;
  @override
  Future<CompanyClaim?> latest() async => current;
  @override
  Future<bool> claimable(String id) async => true;
  @override
  Future<List<ClaimCompany>> find({String? name, String? id}) async {
    if (id == 'company' || name == 'Elmun') return [_match];
    if (name == 'Owned') {
      return [
        const ClaimCompany(
          id: 'taken',
          name: 'Owned',
          claimable: false,
          exact: true,
        ),
      ];
    }
    return [];
  }

  @override
  Future<void> request({
    required String companyId,
    required String position,
    required String contact,
    required String evidence,
  }) async {
    submitted = [companyId, position, contact, evidence];
    current = _claim(ClaimStatus.pending);
  }

  @override
  Future<void> cancel(String id) async {
    expect(id, 'a');
    current = _claim(ClaimStatus.cancelled);
  }
}

class _Admin implements CompanyAdminRepository {
  Company? owner;
  int creations = 0;
  @override
  Future<Company?> myCompany() async => owner;

  @override
  Future<Company> createCompany({
    required String name,
    String? industry,
    String? size,
    String? about,
    String? website,
    String? headquarters,
  }) async {
    creations++;
    return Company(id: 'new', name: name);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<SharedPreferences> _pump(
  WidgetTester tester,
  _Claims claims,
  _Admin admin, {
  String? id,
}) async {
  SharedPreferences.setMockInitialValues({});
  final prefs = await SharedPreferences.getInstance();
  final router = GoRouter(
    initialLocation: id == null
        ? Routes.employerOnboard
        : Routes.companyClaim(id),
    routes: [
      GoRoute(
        path: Routes.employerOnboard,
        builder: (_, s) =>
            CreateCompanyPage(claimCompanyId: s.uri.queryParameters['claim']),
      ),
      GoRoute(
        path: Routes.employerDashboard,
        builder: (_, _) => const Scaffold(body: Text('Dashboard')),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        companyClaimsProvider.overrideWithValue(claims),
        companyAdminRepositoryProvider.overrideWithValue(admin),
        sharedPreferencesProvider.overrideWithValue(prefs),
      ],
      child: MaterialApp.router(
        theme: AppTheme.light(),
        locale: const Locale('en'),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        routerConfig: router,
      ),
    ),
  );
  await tester.pumpAndSettle();
  return prefs;
}

Future<void> _tap(WidgetTester tester, String text) async {
  final label = find.text(text).last;
  await tester.ensureVisible(label);
  await tester.pumpAndSettle();
  await tester.tap(label);
  await tester.pumpAndSettle();
}

void main() {
  for (final (claimable, onVacancy, question, path) in [
    (true, true, 'Is this your company?', Routes.companyClaim('c1')),
    (true, false, 'Is this your company?', Routes.companyClaim('c1')),
    (false, true, 'Is this your vacancy?', Routes.employerOnboard),
    (false, false, null, null),
  ]) {
    testWidgets('owner offer: claimable $claimable, vacancy $onVacancy', (
      tester,
    ) async {
      String? opened;
      final router = GoRouter(
        routes: [
          GoRoute(
            path: '/',
            builder: (_, _) => Scaffold(
              body: CompanyClaimOffer(companyId: 'c1', onVacancy: onVacancy),
            ),
          ),
          GoRoute(
            path: Routes.employerOnboard,
            builder: (_, s) {
              opened = s.uri.toString();
              return const SizedBox();
            },
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            canClaimCompanyProvider('c1').overrideWith((_) async => claimable),
          ],
          child: MaterialApp.router(
            theme: AppTheme.light(),
            locale: const Locale('en'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            routerConfig: router,
          ),
        ),
      );
      await tester.pumpAndSettle();
      if (question == null) {
        expect(find.byType(OutlinedButton), findsNothing);
        return;
      }
      expect(find.text(question), findsOneWidget);
      await tester.tap(find.byType(OutlinedButton));
      await tester.pumpAndSettle();
      expect(opened, path);
    });
  }

  testWidgets('exact match prevents duplicate creation before debounce', (
    tester,
  ) async {
    final admin = _Admin();
    await _pump(tester, _Claims(), admin);
    await tester.enterText(find.byType(TextFormField).first, 'Elmun');
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    expect(admin.creations, 0);
    expect(find.text('Is this your company?'), findsWidgets);
    await _tap(tester, 'Verify ownership');
    expect(find.text('Send for review'), findsOneWidget);
  });

  testWidgets('claimed matches cannot be created or claimed', (tester) async {
    final admin = _Admin();
    await _pump(tester, _Claims(), admin);
    await tester.enterText(find.byType(TextFormField).first, 'Owned');
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
    expect(find.text('This company already has an owner.'), findsOneWidget);
    await _tap(tester, 'Continue');
    expect(admin.creations, 0);
    expect(find.text('Verify ownership'), findsNothing);
  });

  testWidgets('unmatched company still creates normally', (tester) async {
    final admin = _Admin();
    await _pump(tester, _Claims(), admin);
    await tester.enterText(find.byType(TextFormField).first, 'NewCo');
    await _tap(tester, 'Continue');
    expect(admin.creations, 1);
    expect(find.text('Dashboard'), findsOneWidget);
  });

  testWidgets(
    'deep link validates proof and waits for manager before changing role',
    (tester) async {
      final claims = _Claims();
      final admin = _Admin();
      final prefs = await _pump(tester, claims, admin, id: 'company');
      await _tap(tester, 'Send for review');
      expect(find.text('Enter 10–1500 characters.'), findsOneWidget);
      expect(claims.submitted, isNull);
      for (final (i, value) in [
        ' Owner ',
        ' work@elmun.uz ',
        ' https://elmun.uz/team ',
      ].indexed) {
        await tester.enterText(find.byType(TextFormField).at(i), value);
      }
      await _tap(tester, 'Send for review');
      expect(claims.submitted, [
        'company',
        'Owner',
        'work@elmun.uz',
        'https://elmun.uz/team',
      ]);
      expect(find.text('Awaiting manager review'), findsOneWidget);
      expect(admin.creations, 0);
      expect(prefs.getString(CacheKeys.userRole), isNull);
      claims.current = _claim(ClaimStatus.approved);
      await _tap(tester, 'Check status');
      await _tap(tester, 'Open employer dashboard');
      expect(prefs.getString(CacheKeys.userRole), isNull);
      admin.owner = const Company(id: 'company', name: 'Elmun');
      await _tap(tester, 'Open employer dashboard');
      expect(find.text('Dashboard'), findsOneWidget);
      expect(prefs.getString(CacheKeys.userRole), 'employer');
    },
  );

  testWidgets('rejected request exposes the reason and allows a retry', (
    tester,
  ) async {
    await _pump(
      tester,
      _Claims()..current = _claim(ClaimStatus.rejected),
      _Admin(),
    );
    expect(find.text('Please provide the official website.'), findsOneWidget);
    await _tap(tester, 'Resubmit request');
    expect(find.text('Send for review'), findsOneWidget);
  });

  testWidgets('pending requests can be withdrawn after confirmation', (
    tester,
  ) async {
    final claims = _Claims()..current = _claim(ClaimStatus.pending);
    await _pump(tester, claims, _Admin());
    await _tap(tester, 'Withdraw request');
    expect(claims.current!.status, ClaimStatus.pending);
    await _tap(tester, 'Withdraw request');
    expect(claims.current!.status, ClaimStatus.cancelled);
    expect(find.text('Set up your company'), findsOneWidget);
  });
}
