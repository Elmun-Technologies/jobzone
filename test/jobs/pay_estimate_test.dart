import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/jobs/data/pay_estimate_repository.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/domain/pay_estimate.dart';
import 'package:jobzone/features/jobs/presentation/widgets/pay_estimate_line.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

const _estimate = PayEstimate(
  low: 4000000,
  high: 6500000,
  employers: 12,
  local: true,
);

Job _job(Map<String, dynamic> over) => Job.fromMap({
  'id': 'j1',
  'title': 'Oshpaz',
  'company_id': 'c1',
  'company_name': 'Korzinka',
  'status': 'open',
  'salary_period': 'month',
  ...over,
});

void main() {
  test('one moment is one question, sixty vacancies at most', () async {
    final asked = <int>[];
    final repo = PayEstimateRepository((ids) async {
      asked.add(ids.length);
      return {'j0': _estimate};
    });
    final answers = await Future.wait([
      for (var i = 0; i < 70; i++) repo.find('j$i'),
      repo.find('j0'),
    ]);
    expect(asked, [60, 10]);
    expect(answers.first, _estimate);
    expect(answers.last, _estimate);
    expect(answers[1], isNull);
  });

  test('no answer is no estimate, not an error', () async {
    final repo = PayEstimateRepository((_) async => throw Exception('offline'));
    expect(await repo.find('j1'), isNull);
  });

  test('only an open monthly vacancy without pay is asked about', () {
    expect(wantsPayEstimate(_job({})), isTrue);
    expect(wantsPayEstimate(_job({'salary_min': 5000000})), isFalse);
    expect(wantsPayEstimate(_job({'salary_period': 'day'})), isFalse);
    expect(wantsPayEstimate(_job({'status': 'closed'})), isFalse);
  });

  test('a row that makes no sense is refused', () {
    PayEstimate? read(num low, num high) => PayEstimate.fromRow({
      'low': low,
      'high': high,
      'employers': 6,
      'local': false,
    });
    expect(read(0, 5), isNull);
    expect(read(6, 5), isNull);
    expect(read(5000000, 5000000)!.text, isNot(contains('–')));
  });

  test('a channel is not an employer', () {
    expect(_job({'source_name': 'Korzinka'}).hasUnnamedEmployer, isTrue);
    expect(_job({'source_name': 'Ish kanali'}).hasUnnamedEmployer, isFalse);
    expect(_job({}).hasUnnamedEmployer, isFalse);
  });

  testWidgets('says it is an estimate and whose numbers it is', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          payEstimateProvider.overrideWith((ref, id) async => _estimate),
        ],
        child: MaterialApp(
          theme: AppTheme.light(),
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(body: PayEstimateLine(job: _job({}), explain: true)),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('Usually 4'), findsOneWidget);
    expect(find.textContaining('12 employers in this region'), findsOneWidget);
  });
}
