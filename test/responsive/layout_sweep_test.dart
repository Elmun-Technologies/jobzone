import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:jobzone/app/app.dart';
import 'package:jobzone/app/router/app_router.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/features/ai_screening/data/ai_screening_repository.dart';
import 'package:jobzone/features/ai_screening/domain/ai_screening.dart';
import 'package:jobzone/features/jobs/application/jobs_providers.dart';
import 'package:jobzone/features/jobs/data/mock_jobs.dart';
import 'package:jobzone/features/subscriptions/data/subscription_repository.dart';
import 'package:jobzone/features/subscriptions/domain/seeker_plus.dart';
import 'package:jobzone/features/subscriptions/domain/subscription_plan.dart';

import '../ai_screening/screening_fixtures.dart';
import '../subscriptions/plan_fixtures.dart';

/// Every main screen, rendered on the smallest phone we support, a tablet,
/// and with the large text a lot of older users set. Any RenderFlex overflow
/// (the yellow-black stripe in debug, silently clipped text in release) fails
/// with the route, size and text scale named.
const _routes = <String>[
  Routes.home,
  Routes.welcome,
  Routes.chooseLanguage,
  Routes.onboarding,
  Routes.signIn,
  Routes.phoneSignIn,
  Routes.createAccount,
  Routes.chooseRole,
  Routes.completeProfile,
  Routes.setupJobType,
  Routes.setupExperience,
  Routes.setupWorkingModel,
  Routes.setupJobTitle,
  Routes.permLocation,
  Routes.permNotifications,
  Routes.explore,
  Routes.search,
  Routes.filter,
  Routes.bookmarks,
  Routes.chat,
  Routes.profile,
  Routes.notifications,
  Routes.yourProfile,
  Routes.resumeHome,
  Routes.resumeAgent,
  Routes.accountApplications,
  Routes.accountArchived,
  Routes.accountSeekingStatus,
  Routes.savedSearches,
  Routes.accountSettings,
  Routes.accountNotificationSettings,
  Routes.accountLanguage,
  Routes.accountHelp,
  Routes.telegramChannels,
  '/jobs/mock-1',
  '/jobs/mock-1/apply',
  '/companies/c-acme',
  '/chat/conv-1',
  Routes.employerDashboard,
  Routes.employerJobs,
  Routes.employerApplicants,
  Routes.employerCompany,
  Routes.employerPostJob,
  '/employer/applicants/app-1',
  Routes.employerCompanyEdit,
  Routes.employerOnboard,
  Routes.employerCompanyPeople,
  Routes.employerCompanyGallery,
  '/employer/jobs/mock-1/edit',
  '/employer/jobs/mock-1/applicants',
  Routes.permLocationManual,
  Routes.suggestedJobs,
  Routes.recentJobs,
  '/collection/part_time',
  '/category/Logistics',
  '/jobs/mock-1/apply/success',
  '/jobs/mock-1/review/new',
  '/companies/c-acme/review/new',
  Routes.accountPersonalInfo,
  Routes.accountAnalytics,
  Routes.accountPassword,
  Routes.accountPrivacy,
  Routes.accountInvite,
  Routes.subscriptions,
  Routes.profileContactInfo,
  Routes.profileAbout,
  Routes.profileExperience,
  Routes.profileEducation,
  Routes.profileSkills,
  Routes.profileResume,
  '/account/my-applications/app-1',
  // A vacancy imported from a public source (0110): source note, and the call
  // and Telegram buttons in place of apply.
  '/jobs/imported-1',
  '/jobs/imported-1/apply',
  // Subscription plans (0109), swept with the catalog and a paid plan so the
  // cards, the checkout and "my plan" render in their fullest state; the
  // vacancy shows the early-access notice to a person without the plan.
  Routes.plans,
  '/plans/seeker_start',
  Routes.myPlan,
  Routes.employerPlans,
  '/employer/plans/employer_business',
  Routes.employerMyPlan,
  Routes.employerAnalytics,
  '/jobs/early-1',
  // Résumé views (0115) on the free plan: the count and the locked list.
  Routes.resumeViews,
  // 0119: a collection with vacancies, and the verification request.
  Routes.collections,
  Routes.verification,
  // AI screening (0121): the candidate's consent, test, interview and end
  // state; the employer's settings + ranking and a scorecard. The entry row
  // on the applicants page and the card's call to action are swept with them.
  '/account/my-applications/app-1/screening',
  '/account/my-applications/app-test/screening',
  '/account/my-applications/app-talk/screening',
  '/account/my-applications/app-done/screening',
  '/employer/jobs/mock-1/screening',
  '/employer/jobs/mock-1/screening/app-1',
];

const _sizes = <String, Size>{
  'phone-320': Size(320, 568),
  'phone-390': Size(390, 844),
  'tablet-820': Size(820, 1180),
};

void main() {
  // uz is the product's language; ru has the longest labels. Every size runs
  // in uz, and the tightest case (320px, large text) in ru as well.
  final variants = <(String, Size, double, String)>[
    for (final scale in [1.0, 1.3])
      for (final e in _sizes.entries) (e.key, e.value, scale, 'uz'),
    ('phone-320', _sizes['phone-320']!, 1.3, 'ru'),
  ];
  for (final (name, size, scale, locale) in variants) {
    testWidgets('no overflow · $name · text ×$scale · $locale', (tester) async {
      tester.view.physicalSize = size * 2;
      tester.view.devicePixelRatio = 2;
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

      // Large text also runs with a home point set, so the commute badges,
      // the route strip and the radius chips are swept in their widest
      // state; normal text keeps the "set your home" prompts.
      SharedPreferences.setMockInitialValues({
        CacheKeys.locale: locale,
        if (scale > 1) CacheKeys.homePoint: '|41.2995,69.2401',
      });
      final prefs = await SharedPreferences.getInstance();
      final container = ProviderContainer(
        overrides: [
          sharedPreferencesProvider.overrideWithValue(prefs),
          subscriptionPlansProvider.overrideWith((ref) async => kPlans),
          mySubscriptionProvider.overrideWith(
            (ref) async => MySubscription.fromMap({
              'plan_code': 'seeker_free',
              'audience': 'seeker',
              'rank': 0,
              'name': 'Bepul',
              'entitlements': {'saved_searches': 2},
              'enabled': true,
            }, trialAvailable: true),
          ),
          resumeViewsProvider.overrideWith(
            (ref) async => (count: 12, viewers: null),
          ),
          collectionJobsProvider(
            'high_pay',
          ).overrideWith((ref) async => mockJobs.take(3).toList()),
          myVerificationProvider.overrideWith(
            (ref) async => const WorkerVerification(
              status: VerificationStatus.rejected,
              note: 'Pasport rasmi oʻqilmadi, qayta yuboring',
            ),
          ),
          // AI screening (0121): every step of the candidate's flow, the
          // employer's page with a ranking, and one scorecard.
          myScreeningProvider('app-1').overrideWith((ref) async => fxInvited()),
          myScreeningProvider(
            'app-test',
          ).overrideWith((ref) async => fxTesting()),
          myScreeningProvider(
            'app-talk',
          ).overrideWith((ref) async => fxInterview()),
          myScreeningProvider('app-done').overrideWith((ref) async => fxDone()),
          myScreeningsProvider.overrideWith(
            (ref) async => const {'local-seed-1': ScreeningStatus.invited},
          ),
          screeningQuotaProvider.overrideWith((ref) async => fxQuota),
          jobScreeningProvider(
            'mock-1',
          ).overrideWith((ref) async => fxJobState()),
          screeningDetailProvider(
            'app-1',
          ).overrideWith((ref) async => fxDetail()),
          jobByIdProvider('early-1').overrideWith(
            (ref) async => mockJobs.first.copyWith(
              id: 'early-1',
              earlyAccessUntil: DateTime.now().add(const Duration(hours: 30)),
            ),
          ),
          jobByIdProvider('imported-1').overrideWith(
            (ref) async => mockJobs.first.copyWith(
              id: 'imported-1',
              sourceName: 'Toshkent ish eʼlonlari kanali',
              sourceUrl: 'https://t.me/ish_toshkent/41',
              sourceContact: '@hr_korzinka',
              contactPhone: '+998901112233',
              showPhoneOnListing: true,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      final problems = <String>[];
      var current = '';
      final previous = FlutterError.onError;
      FlutterError.onError = (details) {
        final msg = details.exceptionAsString().split('\n').first;
        final key = '$current: $msg';
        if (!problems.contains(key) && const bool.fromEnvironment('DUMP')) {
          // ignore: avoid_print
          print(
            '=== $key\n${details.toString().split('\n').take(40).join('\n')}',
          );
        }
        problems.add(key);
      };

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: const YollaApp(),
        ),
      );
      await tester.pump(const Duration(milliseconds: 100));
      final GoRouter router = container.read(goRouterProvider);

      for (final r in _routes) {
        current = r;
        router.go(r);
        for (var i = 0; i < 6; i++) {
          await tester.pump(const Duration(milliseconds: 250));
        }
        final e = tester.takeException();
        if (e != null) problems.add('$r: ${e.toString().split('\n').first}');
      }
      FlutterError.onError = previous;

      expect(problems, isEmpty, reason: problems.toSet().join('\n'));
    });
  }
}
