import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/applications/data/applications_repository.dart';
import 'package:jobzone/features/applications/presentation/apply_job_page.dart';
import 'package:jobzone/features/jobs/application/jobs_providers.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/domain/screening_question.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class _RequirementsChangedRepository implements ApplicationsRepository {
  _RequirementsChangedRepository(this.onInsert);
  final void Function() onInsert;

  @override
  Future<void> apply({
    required Job job,
    String? coverLetter,
    Map<String, dynamic>? answers,
    String? resumeId,
  }) async {
    onInsert();
    throw const PostgrestException(
      code: 'P0001',
      message: 'application_requirements_changed',
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  testWidgets('refreshes requirements and keeps draft', (tester) async {
    tester.view.physicalSize = const Size(1000, 1200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    var currentJob = const Job(
      id: 'job',
      title: 'Engineer',
      companyId: 'company',
      companyName: 'Company',
      allowIncompleteResume: true,
      screeningQuestions: [
        ScreeningQuestion(id: 'q1', label: 'Experience', required: true),
      ],
    );
    final repo = _RequirementsChangedRepository(() {
      currentJob = currentJob.copyWith(
        screeningQuestions: const [
          ScreeningQuestion(id: 'q1', label: 'Experience', required: true),
          ScreeningQuestion(id: 'q2', label: 'New question', required: true),
        ],
      );
    });
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          jobByIdProvider('job').overrideWith((ref) async => currentJob),
          applicationsRepositoryProvider.overrideWithValue(repo),
        ],
        child: MaterialApp(
          theme: AppTheme.light(),
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: const ApplyJobPage(jobId: 'job'),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).first, 'Five years');
    await tester.enterText(find.byType(TextFormField).last, 'My letter');
    await tester.tap(find.text('Submit'));
    await tester.pumpAndSettle();

    expect(find.text('New question *'), findsOneWidget);
    expect(find.text('Five years'), findsOneWidget);
    expect(find.text('My letter'), findsOneWidget);
  });
}
