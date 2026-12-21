import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/employer/data/employer_plan_repository.dart';
import 'package:jobzone/features/employer/presentation/jobs/post_job_page.dart';
import 'package:jobzone/features/jobs/application/jobs_providers.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/presentation/job_details_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  const job = Job(
    id: 'preview-test',
    title: 'Engineer',
    companyId: 'company',
    companyName: 'Factory',
    skills: ['Flutter'],
  );

  Future<int> render(WidgetTester tester, Widget page) async {
    var views = 0;
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sharedPreferencesProvider.overrideWithValue(prefs),
          jobByIdProvider(job.id).overrideWith((ref) async => job),
          jobViewLoggerProvider(job.id).overrideWith((ref) async {
            views++;
          }),
        ],
        child: MaterialApp(
          theme: AppTheme.light(),
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: page,
        ),
      ),
    );
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
    return views;
  }

  testWidgets(
    'the form validates the collapsed salary and retains edits after preview',
    (tester) async {
      await render(tester, const PostJobPage(job: job));
      await tester.enterText(find.byType(TextField).first, 'Updated title');
      await tester.tap(find.text('Preview'));
      await tester.pumpAndSettle();
      expect(find.text('Updated title'), findsOneWidget);
      await tester.tap(find.text('Close preview'));
      await tester.pumpAndSettle();
      expect(find.text('Updated title'), findsOneWidget);
      await tester.tap(find.text('Publish'));
      await tester.pumpAndSettle();
      expect(
        find.descendant(
          of: find.byType(SnackBar),
          matching: find.text('Enter a salary'),
        ),
        findsOneWidget,
      );
    },
  );

  testWidgets('employer preview has no public actions or view event', (
    tester,
  ) async {
    expect(await render(tester, const JobPreviewPage(job: job)), 0);
    expect(find.text(job.title), findsOneWidget);
    expect(find.text('Close preview'), findsOneWidget);
    expect(find.text('Apply for Job'), findsNothing);
    expect(find.byIcon(Icons.bookmark_border_rounded), findsNothing);
    expect(find.byIcon(Icons.share_outlined), findsNothing);
    expect(find.byIcon(Icons.flag_outlined), findsNothing);
  });

  testWidgets('open job still counts a view and offers seeker actions', (
    tester,
  ) async {
    expect(await render(tester, JobDetailsPage(jobId: job.id)), 1);
    expect(find.text('Close preview'), findsNothing);
    expect(find.text('Apply for Job'), findsOneWidget);
    expect(find.byIcon(Icons.share_outlined), findsOneWidget);
  });
}
