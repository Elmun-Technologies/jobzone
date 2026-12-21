import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/applications/application/applications_controller.dart';
import 'package:jobzone/features/applications/domain/application.dart';
import 'package:jobzone/features/applications/presentation/application_success_page.dart';
import 'package:jobzone/features/applications/presentation/apply_job_page.dart';
import 'package:jobzone/features/jobs/application/jobs_providers.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/presentation/job_details_page.dart';
import 'package:jobzone/features/jobs/presentation/widgets/quick_apply_button.dart';
import 'package:jobzone/features/profile/application/cv_providers.dart';
import 'package:jobzone/features/profile/data/profile_repository.dart';
import 'package:jobzone/features/profile/domain/cv_models.dart';
import 'package:jobzone/features/profile/domain/user_profile.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:jobzone/shared/enums/enums.dart';

const _job = Job(
  id: 'job',
  title: 'Dispatcher',
  companyId: 'company',
  companyName: 'Transit',
  city: 'Tashkent',
);

Future<void> _start(
  WidgetTester tester, {
  required Widget page,
  Future<Job?> Function()? loadJob,
  Future<List<Resume>> Function()? loadResumes,
  List<Application> applications = const [],
}) async {
  final router = GoRouter(
    routes: [
      GoRoute(path: '/', builder: (_, _) => page),
      for (final path in [
        Routes.home,
        Routes.search,
        Routes.accountApplications,
        Routes.applicationStatus('latest'),
        Routes.applyJob('job'),
        Routes.jobDetails('job'),
      ])
        GoRoute(
          path: path,
          builder: (_, _) => Scaffold(body: Text(path)),
        ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        jobByIdProvider(
          'job',
        ).overrideWith((_) async => loadJob == null ? _job : await loadJob()),
        currentProfileProvider.overrideWith(
          (_) async => const UserProfile(fullName: 'Test'),
        ),
        resumesControllerProvider.overrideWithBuild(
          (_, _) async =>
              loadResumes == null ? <Resume>[] : await loadResumes(),
        ),
        applicationsControllerProvider.overrideWithBuild(
          (_, _) async => applications,
        ),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        theme: AppTheme.light(),
        locale: const Locale('en'),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'no CV on file routes a required quick application to the uploader',
    (tester) async {
      await _start(
        tester,
        page: const Scaffold(body: QuickApplyButton(job: _job)),
      );
      await tester.tap(find.byIcon(Icons.bolt_rounded));
      await tester.pumpAndSettle();
      expect(find.text(Routes.applyJob('job')), findsOneWidget);
    },
  );

  testWidgets(
    'CV failure is retryable and keeps both the vacancy and letter visible',
    (tester) async {
      var calls = 0;
      await _start(
        tester,
        page: const ApplyJobPage(jobId: 'job'),
        loadJob: () async => _job.copyWith(requireCoverLetter: true),
        loadResumes: () async {
          if (calls++ == 0) throw StateError('offline');
          return const [Resume(id: 'cv', title: 'My CV', filePath: 'cv.pdf')];
        },
      );
      expect(find.text('Dispatcher'), findsOneWidget);
      expect(find.textContaining('Transit'), findsOneWidget);
      expect(find.text('Résumé *'), findsOneWidget);
      expect(find.text('Cover letter *'), findsOneWidget);
      expect(find.textContaining('(optional)'), findsNothing);
      await tester.enterText(find.byType(TextFormField), 'My draft');
      await tester.ensureVisible(find.text('Retry'));
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.text('My CV'), findsOneWidget);
      expect(find.text('My draft'), findsOneWidget);
      expect(find.byIcon(Icons.radio_button_checked_rounded), findsOneWidget);
    },
  );

  testWidgets('an expired job offers search rather than an application', (
    tester,
  ) async {
    await _start(
      tester,
      page: const ApplyJobPage(jobId: 'job'),
      loadJob: () async => _job.copyWith(expiresAt: DateTime.utc(2020)),
      loadResumes: () async =>
          fail('unavailable job must not load private CVs'),
    );
    expect(find.text('Submit'), findsNothing);
    await tester.tap(find.text('Search'));
    await tester.pumpAndSettle();
    expect(find.text(Routes.search), findsOneWidget);
  });

  testWidgets(
    'failed details can retry, then leave a missing listing even as first route',
    (tester) async {
      var calls = 0;
      await _start(
        tester,
        page: const JobDetailsPage(jobId: 'job'),
        loadJob: () async {
          if (calls++ == 0) throw StateError('offline');
          return null;
        },
      );
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.text('Vacancy no longer available'), findsOneWidget);
      await tester.tap(find.byIcon(Icons.arrow_back_rounded));
      await tester.pumpAndSettle();
      expect(find.text(Routes.home), findsOneWidget);
    },
  );

  testWidgets(
    'a repeated application link goes to its latest status instead of sending again',
    (tester) async {
      await _start(
        tester,
        page: const ApplyJobPage(jobId: 'job'),
        applications: [
          for (final id in ['latest', 'old'])
            Application(
              id: id,
              job: _job,
              status: ApplicationStatus.submitted,
              appliedAt: DateTime.utc(2026),
            ),
        ],
      );
      expect(find.text('Submit'), findsNothing);
      await tester.tap(find.text('Application status'));
      await tester.pumpAndSettle();
      expect(find.text(Routes.applicationStatus('latest')), findsOneWidget);
    },
  );

  testWidgets(
    'confirmation offers tracking and home without implying cancellation',
    (tester) async {
      await _start(tester, page: const ApplicationSuccessPage());
      expect(find.text('Application sent'), findsOneWidget);
      expect(find.text('Cancel'), findsNothing);
      expect(find.text('Back to home'), findsOneWidget);
      await tester.tap(find.text('View my applications'));
      await tester.pumpAndSettle();
      expect(find.text(Routes.accountApplications), findsOneWidget);
    },
  );
}
