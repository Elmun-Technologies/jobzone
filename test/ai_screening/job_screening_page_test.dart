import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/ai_screening/data/ai_screening_repository.dart';
import 'package:jobzone/features/ai_screening/domain/ai_screening.dart';
import 'package:jobzone/features/ai_screening/presentation/job_screening_page.dart';
import 'package:jobzone/features/ai_screening/presentation/screening_scorecard_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

import 'fake_screening_repository.dart';
import 'screening_fixtures.dart';

Widget _app(FakeScreeningRepository repo, Widget home) => ProviderScope(
  overrides: [aiScreeningRepositoryProvider.overrideWithValue(repo)],
  child: MaterialApp(
    theme: AppTheme.light(),
    locale: const Locale('en'),
    supportedLocales: AppLocalizations.supportedLocales,
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    home: home,
  ),
);

const _page = JobScreeningPage(jobId: 'mock-1');

void main() {
  testWidgets('while the service is off there is nothing to set up', (
    tester,
  ) async {
    final repo = FakeScreeningRepository()
      ..job = fxJobState(configured: false, quota: ScreeningQuota.off);
    await tester.pumpWidget(_app(repo, _page));
    await tester.pumpAndSettle();
    expect(find.text('AI screening is not switched on yet'), findsOneWidget);
    expect(find.text('Save'), findsNothing);
  });

  testWidgets("a new vacancy starts off, on its category's track", (
    tester,
  ) async {
    final repo = FakeScreeningRepository()..job = fxJobState(configured: false);
    await tester.pumpWidget(_app(repo, _page));
    await tester.pumpAndSettle();

    await tapOn(tester, find.byType(Switch));
    await tester.pump();
    await reach(tester, find.text('Top 3'));
    await tapOn(tester, find.text('Top 3'));
    await tester.pump();
    await reach(tester, find.text('Save'));
    await tapOn(tester, find.text('Save'));
    await tester.pumpAndSettle();
    // The retail vacancy suggested the retail track.
    expect(repo.calls, ['set:retail_sales:true:3']);
    expect(find.text('Screening is on'), findsOneWidget);
    // Nobody has applied since: the ranking says what will appear.
    await reach(tester, find.text('No results yet'));
  });

  testWidgets('without interviews it explains how to get them', (tester) async {
    final repo = FakeScreeningRepository()..job = fxJobState(configured: false);
    await tester.pumpWidget(_app(repo, _page));
    await tester.pumpAndSettle();
    repo.nextError = const ScreeningEmployerException(
      ScreeningEmployerError.locked,
    );
    await tapOn(tester, find.byType(Switch));
    await tester.pump();
    await reach(tester, find.text('Save'));
    await tapOn(tester, find.text('Save'));
    await tester.pumpAndSettle();
    expect(find.text('No interviews available'), findsOneWidget);
    expect(
      find.textContaining('buy a pack of interviews or move to a plan'),
      findsOneWidget,
    );
  });

  testWidgets('shows what is left and ranks the candidates', (tester) async {
    final repo = FakeScreeningRepository()..job = fxJobState();
    await tester.pumpWidget(_app(repo, _page));
    await tester.pumpAndSettle();

    // 20 a month, 7 used, 10 from packs.
    await reach(tester, find.text('23'));
    expect(find.text('7 / 20'), findsOneWidget);

    await reach(
      tester,
      find.text('Completed: 2 · In progress: 1 · Not taken: 1'),
    );
    await reach(tester, find.text('Rank 1'));
    expect(find.text('Dilnoza Abdurahmonova-Yoʻldosheva'), findsOneWidget);
    expect(find.text('89'), findsOneWidget);
    expect(find.text('Strong'), findsOneWidget);
    expect(find.text('Shortlisted'), findsOneWidget);

    await reach(tester, find.text('Jasur Karimov'));
    expect(find.text('Worth a look'), findsOneWidget);
    // The test alone: why, in the database's own flag.
    expect(find.text('No interview'), findsOneWidget);
    expect(find.text('Very short answers'), findsOneWidget);

    // A nameless candidate still has a row; one who declined has no score.
    await reach(tester, find.text('Interview in progress'));
    expect(find.text('Candidate'), findsOneWidget);
    await reach(tester, find.text('Declined the screening'));
    // The agent recommends; the employer decides.
    await reach(
      tester,
      find.textContaining('Whether to invite or reject is your decision'),
    );
  });

  testWidgets('a pack is bought from the wallet after a confirmation', (
    tester,
  ) async {
    final repo = FakeScreeningRepository()..job = fxJobState();
    await tester.pumpWidget(_app(repo, _page));
    await tester.pumpAndSettle();

    await reach(tester, find.text('10 interviews'));
    await tapOn(tester, find.text('10 interviews'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Charge the wallet?'), findsOneWidget);
    await tapOn(tester, find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(repo.calls, isEmpty);

    await tapOn(tester, find.text('10 interviews'));
    await tester.pumpAndSettle();
    await tapOn(tester, find.text('Yes, buy'));
    await tester.pumpAndSettle();
    expect(repo.calls, ['buy:10']);
    expect(find.text('10 interviews added'), findsOneWidget);
  });

  testWidgets('an empty wallet offers a top-up instead', (tester) async {
    final repo = FakeScreeningRepository()..job = fxJobState();
    await tester.pumpWidget(_app(repo, _page));
    await tester.pumpAndSettle();
    repo.nextError = const ScreeningEmployerException(
      ScreeningEmployerError.insufficientFunds,
    );
    await reach(tester, find.text('50 interviews'));
    await tapOn(tester, find.text('50 interviews'));
    await tester.pumpAndSettle();
    await tapOn(tester, find.text('Yes, buy'));
    await tester.pumpAndSettle();
    expect(find.text('Not enough money in the wallet'), findsOneWidget);
    expect(find.text('Top up the wallet'), findsOneWidget);
  });

  testWidgets('the scorecard lists the evidence in the track’s order', (
    tester,
  ) async {
    final repo = FakeScreeningRepository()
      ..job = fxJobState()
      ..scorecard = fxDetail();
    await tester.pumpWidget(
      _app(
        repo,
        const ScreeningScorecardPage(
          jobId: 'mock-1',
          applicationId: 'app-1',
          candidateName: 'Dilnoza',
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Dilnoza'), findsOneWidget);
    expect(find.text('71'), findsOneWidget);
    expect(find.text('Worth a look'), findsOneWidget);
    expect(
      find.text('Answers were very short, without examples.'),
      findsOneWidget,
    );

    // The track lists customer service, selling, cash accuracy; the scores
    // came in another order and are shown in the track's.
    // The middle one in view keeps all three built (a row scrolled just
    // past the edge counts as offstage to a finder).
    await reach(tester, find.text('Sotish'));
    final order = [
      for (final name in ['Mijozga xizmat', 'Sotish', 'Kassada aniqlik'])
        tester.getTopLeft(find.text(name, skipOffstage: false)).dy,
    ];
    expect(order, orderedEquals([...order]..sort()));
    expect(find.text('5 / 5', skipOffstage: false), findsOneWidget);

    await reach(tester, find.text('Not answered'));
    expect(find.text('Wrong'), findsOneWidget);
    expect(find.text('Right'), findsOneWidget);
    await reach(tester, find.text('Interview transcript'));
  });

  testWidgets('a scorecard that is not there says so', (tester) async {
    final repo = FakeScreeningRepository()..job = fxJobState();
    await tester.pumpWidget(
      _app(
        repo,
        const ScreeningScorecardPage(jobId: 'mock-1', applicationId: 'x'),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('No results yet'), findsOneWidget);
  });
}
