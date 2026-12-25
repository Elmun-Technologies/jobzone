import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
// The image cache's own dependency; only its test double is set up here.
// ignore: depend_on_referenced_packages
import 'package:sqflite/sqflite.dart'
    show databaseFactory, databaseFactorySqflitePlugin;

import 'package:jobzone/app/app.dart';
import 'package:jobzone/app/router/app_router.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/features/ai_screening/data/ai_screening_repository.dart';
import 'package:jobzone/features/ai_screening/domain/ai_screening.dart';

import '../ai_screening/screening_fixtures.dart';

/// Every main screen against Flutter's own accessibility guidelines: tap
/// targets of at least 48dp (Android) / 44pt (iOS), every tappable thing
/// named for a screen reader, and text that meets WCAG contrast. A failure
/// names the route and the widget.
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
  Routes.plans,
  '/plans/seeker_start',
  Routes.myPlan,
  Routes.resumeViews,
  Routes.profileContactInfo,
  Routes.profileAbout,
  Routes.profileExperience,
  Routes.profileEducation,
  Routes.profileSkills,
  Routes.profileResume,
  '/account/my-applications/app-1',
  // AI screening (0121): consent, test, interview, the employer's page and a
  // scorecard, plus the entry points on the lists above.
  '/account/my-applications/app-1/screening',
  '/account/my-applications/app-test/screening',
  '/account/my-applications/app-talk/screening',
  '/employer/jobs/mock-1/screening',
  '/employer/jobs/mock-1/screening/app-1',
];

final _guidelines = <String, AccessibilityGuideline>{
  'tap-target-android': androidTapTargetGuideline,
  'tap-target-ios': iOSTapTargetGuideline,
  'labeled': labeledTapTargetGuideline,
  'contrast': textContrastGuideline,
};

void main() {
  testWidgets('accessibility guidelines on every main screen', (tester) async {
    tester.view.physicalSize = const Size(390, 844) * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    // Disposed by hand before the end: the binding checks for a live handle
    // before tear-downs run.
    final semantics = tester.ensureSemantics();

    // The contrast check renders with real async work, which reaches the
    // image cache's path_provider; the test host has no implementation, and
    // the failure would land outside the test's error handler. Answer it
    // here so the run measures the screens, not the host.
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    final tmp = Directory.systemTemp.createTempSync('a11y_sweep');
    addTearDown(() => tmp.deleteSync(recursive: true));
    const pathProvider = MethodChannel('plugins.flutter.io/path_provider');
    messenger.setMockMethodCallHandler(pathProvider, (_) async => tmp.path);
    addTearDown(() => messenger.setMockMethodCallHandler(pathProvider, null));
    // On a Mac the image cache keeps its index in SQLite (on Linux, where CI
    // runs, in a file). Answer as an empty, up-to-date database.
    const sqlite = MethodChannel('com.tekartik.sqflite');
    databaseFactory = databaseFactorySqflitePlugin;
    messenger.setMockMethodCallHandler(sqlite, (call) async {
      if (call.method == 'openDatabase' || call.method == 'insert') return 1;
      if (call.method != 'query') return null;
      final sql = (call.arguments as Map)['sql'] as String;
      return sql.contains('user_version')
          ? {
              'columns': ['user_version'],
              'rows': [
                [3],
              ],
            }
          : {'columns': <String>[], 'rows': <List<Object?>>[]};
    });
    addTearDown(() => messenger.setMockMethodCallHandler(sqlite, null));

    SharedPreferences.setMockInitialValues({CacheKeys.locale: 'uz'});
    final prefs = await SharedPreferences.getInstance();
    final container = ProviderContainer(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
        myScreeningProvider('app-1').overrideWith((ref) async => fxInvited()),
        myScreeningProvider(
          'app-test',
        ).overrideWith((ref) async => fxTesting()),
        myScreeningProvider(
          'app-talk',
        ).overrideWith((ref) async => fxInterview()),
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
      ],
    );
    addTearDown(container.dispose);

    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const YollaApp()),
    );
    await tester.pump(const Duration(milliseconds: 100));
    final GoRouter router = container.read(goRouterProvider);

    final problems = <String>[];
    var current = '';
    // The contrast check renders the screen with real async work, which lets
    // plugins with no test implementation (map platform view, image cache's
    // path_provider) throw. Those are the test host, not the screen; any other
    // error is reported against its route.
    final previous = FlutterError.onError;
    // The test binding answers every HTTP request with a 400, so a network
    // image (a seed avatar) failing to load is the host as well.
    bool hostOnly(Object e) =>
        e is MissingPluginException || e is HttpException;
    FlutterError.onError = (details) {
      if (hostOnly(details.exception)) return;
      problems.add('$current [error] ${details.exceptionAsString()}');
    };
    for (final r in _routes) {
      current = r;
      router.go(r);
      for (var i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 250));
      }
      final e = tester.takeException();
      if (e != null && !hostOnly(e)) {
        problems.add('$r [error] ${e.toString().split('\n').first}');
      }
      for (final g in _guidelines.entries) {
        final result = await g.value.evaluate(tester);
        if (!result.passed) {
          for (final line in (result.reason ?? '').trim().split('\n')) {
            if (line.trim().isEmpty) continue;
            problems.add('$r [${g.key}] $line');
          }
        }
      }
    }
    FlutterError.onError = previous;
    semantics.dispose();
    // ignore: avoid_print
    if (const bool.fromEnvironment('DUMP')) print(problems.join('\n'));
    expect(problems, isEmpty, reason: problems.toSet().join('\n'));
  });
}
