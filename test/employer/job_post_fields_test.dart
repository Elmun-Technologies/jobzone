import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/employer/presentation/jobs/job_post_fields.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/domain/screening_question.dart';

void main() {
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
    expect(snapshot.ageMin, isNull);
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
