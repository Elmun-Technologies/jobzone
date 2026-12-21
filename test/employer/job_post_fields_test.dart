import 'package:flutter/material.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/employer/presentation/jobs/job_requirements_section.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/employer/presentation/jobs/job_post_fields.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/domain/screening_question.dart';

void main() {
  testWidgets(
    'legacy listing shows job qualifications without age or gender controls',
    (tester) async {
      final legacy = Job.fromMap({
        'id': 'legacy',
        'title': 'Driver',
        'company_id': 'company',
        'age_min': 21,
        'age_max': 35,
        'preferred_gender': 'male',
        'start_availability': 'immediate',
      });
      final fields = JobPostFields(legacy);
      addTearDown(fields.dispose);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(
            body: SingleChildScrollView(
              child: JobRequirementsSection(
                fields: fields,
                onEdit: (edit) => edit(),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Candidate requirements'));
      await tester.pumpAndSettle();
      expect(find.text('When can they start?'), findsOneWidget);
      expect(find.text('Preferred gender'), findsNothing);
      expect(find.text('Male'), findsNothing);
      expect(find.text('Age (min)'), findsNothing);
      expect(find.text('Age (max)'), findsNothing);
      expect(fields.snapshot(status: 'open').startAvailability, 'immediate');
    },
  );

  test('one snapshot normalizes editable fields for preview and save', () {
    final fields = JobPostFields(null);
    addTearDown(fields.dispose);
    fields.title.text = '   Operator  ';
    fields.skills.text = ' Flutter,  , Excel ,';
    fields.min.text = '1500000';
    fields.district = 'Chilonzor';
    fields.city.text = 'Tashkent';
    fields.questions = const [
      ScreeningQuestion(id: 'empty', label: ' '),
      ScreeningQuestion(id: 'filled', label: 'Experience?'),
    ];
    final scheduled = DateTime.utc(2030, 4, 1);
    final snapshot = fields.snapshot(status: 'draft', publishAt: scheduled);
    fields.title.text = 'Edited after save';
    expect(snapshot.title, 'Operator');
    expect(snapshot.skills, ['Flutter', 'Excel']);
    expect(snapshot.city, 'Chilonzor');
    expect(snapshot.salaryMin, 1500000);
    expect(snapshot.salaryMax, isNull);
    expect(snapshot.screeningQuestions.single.id, 'filled');
    expect(snapshot.status, 'draft');
    expect(snapshot.publishAt, scheduled);
  });

  test('editing clears optional fields but keeps the listing identity', () {
    final published = DateTime.utc(2025);
    final fields = JobPostFields(
      Job(
        id: 'job',
        title: 'Engineer',
        companyId: 'company',
        companyName: 'Factory',
        firstPublishedAt: published,
        publishAt: DateTime.utc(2030),
        salaryMin: 900,
        salaryMax: 1250,
        startAvailability: 'immediate',
        district: 'Chilonzor',
        hoursPerDay: 8,
        workHours: '9 to 6',
      ),
    );
    addTearDown(fields.dispose);
    fields.salaryDisplay = 'negotiable';
    fields.district = null;
    fields.startAvailability = null;
    fields.workHours.clear();
    fields.hours.clear();
    final snapshot = fields.snapshot(status: 'open');
    expect(snapshot.id, 'job');
    expect(snapshot.companyId, 'company');
    expect(snapshot.firstPublishedAt, published);
    expect(snapshot.publishAt, isNull);
    expect(snapshot.district, isNull);
    expect(snapshot.startAvailability, isNull);
    expect(snapshot.workHours, isNull);
    expect(snapshot.hoursPerDay, isNull);
    expect(snapshot.salaryMin, isNull);
    expect(snapshot.salaryMax, isNull);
  });

  test('salary validation works even when the section is off screen', () {
    final fields = JobPostFields(null);
    addTearDown(fields.dispose);
    for (final input in ['', ' ', 'NaN', 'Infinity', '-1', 'bad']) {
      fields.min.text = input;
      expect(fields.hasValidSalary, isFalse);
      expect(fields.snapshot(status: 'open').salaryText, isNull);
    }
    fields.min.text = '500';
    expect(fields.hasValidSalary, isTrue);
    fields.max.text = 'bad';
    expect(fields.hasValidSalary, isFalse);
    fields.salaryDisplay = 'hidden';
    expect(fields.hasValidSalary, isTrue);
  });
}
