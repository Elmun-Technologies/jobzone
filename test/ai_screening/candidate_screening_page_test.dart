import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/ai_screening/data/ai_screening_repository.dart';
import 'package:jobzone/features/ai_screening/domain/ai_screening.dart';
import 'package:jobzone/features/ai_screening/presentation/candidate_screening_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

import 'fake_screening_repository.dart';
import 'screening_fixtures.dart';

/// The countdown's clock: a widget test's pump moves timers, not the device's
/// time, so the test moves this instead.
DateTime _now = DateTime.now();

Widget _app(FakeScreeningRepository repo, {String locale = 'en'}) =>
    ProviderScope(
      overrides: [
        aiScreeningRepositoryProvider.overrideWithValue(repo),
        screeningNowProvider.overrideWithValue(() => _now),
      ],
      child: MaterialApp(
        theme: AppTheme.light(),
        locale: Locale(locale),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: const CandidateScreeningPage(applicationId: 'app-1'),
      ),
    );

void main() {
  testWidgets('consent starts the test in the chosen language', (tester) async {
    final repo = FakeScreeningRepository()
      ..screening = fxInvited()
      ..onCall = (_) {};
    repo.onCall = (call) {
      if (call.startsWith('start')) repo.screening = fxTesting();
    };
    await tester.pumpWidget(_app(repo, locale: 'ru'));
    await tester.pumpAndSettle();

    // What the candidate agrees to is said before the button.
    expect(find.text('Перед началом'), findsOneWidget);
    expect(
      find.textContaining('8 вопросов, 12 мин:'),
      findsOneWidget,
      reason: 'the test is described with its size and time',
    );
    // A Russian reader starts in Russian and may switch.
    await reach(tester, find.text('Узбекский'));
    await tapOn(tester, find.text('Узбекский'));
    await tester.pump();
    await reach(tester, find.text('Согласен, начать'));
    expect(
      tester.widget<JzPrimaryButton>(find.byType(JzPrimaryButton)).onPressed,
      isNull,
    );
    expect(find.textContaining('Anthropic'), findsWidgets);
    expect(repo.calls, isEmpty);
    await tapOn(tester, find.byType(CheckboxListTile));
    await tester.pump();
    await tapOn(tester, find.text('Согласен, начать'));
    await tester.pumpAndSettle();

    expect(repo.calls, ['start:uz']);
    // The test is on screen, with its clock.
    expect(find.textContaining('Осталось:'), findsOneWidget);
    expect(find.text('Отправить ответы'), findsOneWidget);
  });

  testWidgets('declining asks first and keeps the application', (tester) async {
    final repo = FakeScreeningRepository()..screening = fxInvited();
    repo.onCall = (call) {
      if (call == 'decline') {
        repo.screening = MyScreening.read({'status': 'declined'});
      }
    };
    await tester.pumpWidget(_app(repo));
    await tester.pumpAndSettle();

    await reach(tester, find.text('Decline'));
    await tapOn(tester, find.text('Decline'));
    await tester.pumpAndSettle();
    expect(find.text('Decline the screening?'), findsOneWidget);
    await tapOn(tester, find.text('No'));
    await tester.pumpAndSettle();
    expect(repo.calls, isEmpty);

    await tapOn(tester, find.text('Decline'));
    await tester.pumpAndSettle();
    await tapOn(tester, find.text('Yes, decline'));
    await tester.pumpAndSettle();
    expect(repo.calls, ['decline']);
    expect(find.text('You declined the screening'), findsOneWidget);
  });

  testWidgets('an unanswered question is confirmed and sent as -1', (
    tester,
  ) async {
    final repo = FakeScreeningRepository()..screening = fxTesting();
    repo.onCall = (call) {
      if (call.startsWith('submit')) repo.screening = fxInterview();
    };
    await tester.pumpWidget(_app(repo));
    await tester.pumpAndSettle();

    expect(find.text('0 of 2 answered'), findsOneWidget);
    await tapOn(tester, find.text('12 000 soʻm'));
    await tester.pump();
    expect(find.text('1 of 2 answered'), findsOneWidget);

    await tapOn(tester, find.text('Send answers'));
    await tester.pumpAndSettle();
    expect(find.text('1 question is unanswered'), findsOneWidget);
    await tapOn(tester, find.text('Keep answering'));
    await tester.pumpAndSettle();
    expect(repo.calls, isEmpty);

    await tapOn(tester, find.text('Send answers'));
    await tester.pumpAndSettle();
    await tapOn(tester, find.text('Send anyway'));
    await tester.pumpAndSettle();
    expect(repo.calls, ['submit:[1, -1]']);
    // The interview follows, with the question that was waiting.
    expect(find.textContaining('Kassada kamomad chiqsa'), findsOneWidget);
  });

  testWidgets('when the time runs out the answers so far are sent', (
    tester,
  ) async {
    _now = DateTime.now();
    final repo = FakeScreeningRepository()
      ..screening = fxTesting(left: const Duration(seconds: 90));
    repo.onCall = (call) {
      if (call.startsWith('submit')) repo.screening = fxDone();
    };
    await tester.pumpWidget(_app(repo));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    await tapOn(tester, find.text('13 000 soʻm'));
    await tester.pump();
    expect(repo.calls, isEmpty);

    // Under a minute left, the clock is still running.
    _now = _now.add(const Duration(seconds: 45));
    await tester.pump(const Duration(seconds: 1));
    expect(find.textContaining('Time left: 0:4'), findsOneWidget);
    expect(repo.calls, isEmpty);

    _now = _now.add(const Duration(seconds: 50));
    await tester.pump(const Duration(seconds: 1));
    await tester.pumpAndSettle();
    expect(repo.calls, ['submit:[0, -1]']);
    expect(find.text('Thank you, the screening is complete'), findsOneWidget);
  });

  testWidgets('a failed automatic send is left to the candidate', (
    tester,
  ) async {
    _now = DateTime.now();
    final repo = FakeScreeningRepository()
      ..screening = fxTesting(left: const Duration(seconds: 30))
      ..nextError = StateError('offline');
    await tester.pumpWidget(_app(repo));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    _now = _now.add(const Duration(seconds: 31));
    await tester.pump(const Duration(seconds: 1));
    await tester.pump();
    expect(repo.calls, ['submit:[-1, -1]']);
    expect(
      find.text('Something went wrong. Please try again.'),
      findsOneWidget,
    );
    // The clock does not hammer the server: no second try by itself.
    await tester.pump(const Duration(seconds: 5));
    expect(repo.calls, hasLength(1));
    // The message leaves the screen (it sits over the button while shown).
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();

    // The button sends without asking about the open questions.
    repo.onCall = (_) => repo.screening = fxDone();
    await tapOn(tester, find.text('Send answers'));
    await tester.pumpAndSettle();
    expect(repo.calls, hasLength(2));
    expect(find.text('Thank you, the screening is complete'), findsOneWidget);
  });

  testWidgets('a late test says so and moves on', (tester) async {
    final repo = FakeScreeningRepository()..screening = fxTesting();
    await tester.pumpWidget(_app(repo));
    await tester.pumpAndSettle();
    await tapOn(tester, find.text('12 000 soʻm'));
    await tapOn(tester, find.text('Narx menga bogʻliq emasligini aytaman'));
    await tester.pump();

    repo
      ..nextError = const ScreeningCandidateException(
        ScreeningCandidateError.timeOver,
      )
      ..screening = MyScreening.read({'status': 'expired'});
    await tapOn(tester, find.text('Send answers'));
    await tester.pumpAndSettle();
    expect(
      find.text("The test's time ran out, the answers were not accepted"),
      findsOneWidget,
    );
    expect(find.text('The screening has expired'), findsOneWidget);
  });

  testWidgets('the interview asks, keeps an answer through a failure, ends', (
    tester,
  ) async {
    final repo = FakeScreeningRepository()
      ..screening = fxInterview(transcript: [])
      ..turns.addAll([
        (reply: 'Birinchi savol?', done: false),
        const ScreeningCandidateException(ScreeningCandidateError.unavailable),
        (reply: 'Ikkinchi savol?', done: false),
        (reply: 'Rahmat, suhbat tugadi.', done: true),
      ]);
    await tester.pumpWidget(_app(repo));
    await tester.pumpAndSettle();

    // Opening the screen with nothing asked yet asks for the first question.
    expect(repo.calls, ['turn:']);
    expect(find.text('Birinchi savol?'), findsOneWidget);

    await tester.enterText(find.byType(TextField), '  Birinchi javob  ');
    await tapOn(tester, find.bySemanticsLabel('Send'));
    await tester.pumpAndSettle();
    // The answer stays on screen; the agent could not reply.
    expect(find.text('Birinchi javob'), findsOneWidget);
    expect(
      find.text(
        'The assistant could not answer just now. Your answer is saved.',
      ),
      findsOneWidget,
    );

    // Trying again sends the same answer (the server records it once).
    await tapOn(tester, find.text('Try again'));
    await tester.pumpAndSettle();
    expect(repo.calls, ['turn:', 'turn:Birinchi javob', 'turn:Birinchi javob']);
    expect(find.text('Birinchi javob'), findsOneWidget);
    expect(find.text('Ikkinchi savol?'), findsOneWidget);
    expect(find.text('Try again'), findsNothing);

    repo.onCall = (_) => repo.screening = fxDone();
    await tester.enterText(find.byType(TextField), 'Ikkinchi javob');
    await tapOn(tester, find.bySemanticsLabel('Send'));
    await tester.pumpAndSettle();
    expect(repo.calls.last, 'turn:Ikkinchi javob');
    expect(find.text('Thank you, the screening is complete'), findsOneWidget);
    // No score anywhere on the candidate's side.
    expect(find.textContaining('score'), findsNothing);
    expect(find.byType(TextField), findsNothing);
  });

  testWidgets('an answer the agent never replied to is sent again on return', (
    tester,
  ) async {
    final repo = FakeScreeningRepository()
      ..screening = fxInterview(
        transcript: [
          {'role': 'agent', 'text': 'Savol?'},
          {'role': 'candidate', 'text': 'Javobim'},
        ],
      )
      ..turns.add((reply: 'Keyingi savol?', done: false));
    await tester.pumpWidget(_app(repo));
    await tester.pumpAndSettle();
    expect(repo.calls, ['turn:Javobim']);
    expect(find.text('Javobim'), findsOneWidget);
    expect(find.text('Keyingi savol?'), findsOneWidget);
  });

  testWidgets('a question already waiting is not asked for again', (
    tester,
  ) async {
    final repo = FakeScreeningRepository()..screening = fxInterview();
    await tester.pumpWidget(_app(repo));
    await tester.pumpAndSettle();
    expect(repo.calls, isEmpty);
    // An empty message is not sent.
    await tapOn(tester, find.bySemanticsLabel('Send'));
    await tester.pump();
    expect(repo.calls, isEmpty);
  });

  testWidgets('an interview closed elsewhere reloads into its end state', (
    tester,
  ) async {
    final repo = FakeScreeningRepository()
      ..screening = fxInterview()
      ..turns.add(
        const ScreeningCandidateException(ScreeningCandidateError.closed),
      );
    await tester.pumpWidget(_app(repo));
    await tester.pumpAndSettle();
    repo.screening = fxDone();
    await tester.enterText(find.byType(TextField), 'Javob');
    await tapOn(tester, find.bySemanticsLabel('Send'));
    await tester.pumpAndSettle();
    expect(find.text('Thank you, the screening is complete'), findsOneWidget);
  });

  testWidgets('an application without a screening says the step is closed', (
    tester,
  ) async {
    await tester.pumpWidget(_app(FakeScreeningRepository()));
    await tester.pumpAndSettle();
    expect(find.text('This step is already closed'), findsOneWidget);
    expect(find.text('Back to my applications'), findsOneWidget);
  });
}
