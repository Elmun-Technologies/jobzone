import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/profile/data/resume_agent_repository.dart';
import 'package:jobzone/features/profile/domain/resume_draft.dart';
import 'package:jobzone/features/profile/presentation/resume_agent_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

/// Answers from [replies], in order: an [AgentReply] or an exception.
class _FakeAgent implements ResumeAgentRepository {
  final replies = <Object>[];
  final heard = <List<String>>[];
  ResumeDraft? saved;

  @override
  Future<ResumeDraft> load() async => const ResumeDraft();

  @override
  Future<AgentReply> step(
    ResumeDraft draft,
    List<AgentMessage> messages, {
    required String locale,
    Uint8List? file,
    String? mimeType,
  }) async {
    heard.add([for (final m in messages) m.text]);
    final next = replies.removeAt(0);
    if (next is AgentReply) return next;
    throw next;
  }

  @override
  Future<void> save(ResumeDraft draft) async => saved = draft;
}

const _cook = ResumeDraft(
  positions: ['Cook'],
  skills: ['Plov for 100 people'],
  work: [DraftWork(title: 'Cook', companyName: 'Caravan', startYear: 2021)],
);

Future<_FakeAgent> _open(WidgetTester tester) async {
  final agent = _FakeAgent();
  final router = GoRouter(
    initialLocation: '/',
    routes: [
      GoRoute(
        path: '/',
        builder: (c, _) => Scaffold(
          body: TextButton(
            onPressed: () => c.push(Routes.resumeAgent),
            child: const Text('open'),
          ),
        ),
      ),
      GoRoute(
        path: Routes.resumeAgent,
        builder: (_, _) => const ResumeAgentPage(),
      ),
      GoRoute(
        path: Routes.yourProfile,
        builder: (_, _) => const Scaffold(body: Text('my profile')),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [resumeAgentRepositoryProvider.overrideWithValue(agent)],
      child: MaterialApp.router(
        theme: AppTheme.light(),
        locale: const Locale('en'),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        routerConfig: router,
      ),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
  return agent;
}

Future<void> _startTalk(WidgetTester tester) async {
  await tester.tap(find.text('Answer questions'));
  await tester.pumpAndSettle();
  expect(find.textContaining('Anthropic'), findsOneWidget);
  await tester.tap(find.text('I agree, start'));
  await tester.pumpAndSettle();
}

Future<void> _say(WidgetTester tester, String text) async {
  await tester.enterText(find.byType(TextField), text);
  await tester.tap(find.byIcon(Icons.send_rounded));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('nothing is sent before the person agrees and answers', (
    tester,
  ) async {
    final agent = await _open(tester);
    await _startTalk(tester);
    expect(find.text('What work are you looking for?'), findsOneWidget);
    expect(agent.heard, isEmpty);
  });

  testWidgets('answers become a résumé the person reads and saves', (
    tester,
  ) async {
    final agent = await _open(tester);
    agent.replies.addAll([
      const AgentReply(
        draft: _cook,
        question: 'How long did you work there?',
        options: ['3 years'],
      ),
      const AgentReply(draft: _cook, done: true),
    ]);
    await _startTalk(tester);
    await _say(tester, 'cook');
    expect(agent.heard.single, ['What work are you looking for?', 'cook']);

    await tester.tap(find.text('3 years'));
    await tester.pumpAndSettle();
    expect(agent.heard.last.last, '3 years');
    expect(find.byType(TextField), findsNothing);
    expect(agent.saved, isNull);

    await tester.tap(find.text('Save to my profile'));
    await tester.pumpAndSettle();
    expect(agent.saved, same(_cook));
    expect(find.text('my profile'), findsOneWidget);
  });

  testWidgets('a lost answer is sent again, not asked again', (tester) async {
    final agent = await _open(tester);
    agent.replies.addAll([
      const ResumeAgentException(ResumeAgentError.failed),
      const AgentReply(draft: _cook, question: 'Where?'),
    ]);
    await _startTalk(tester);
    await _say(tester, 'cook');
    expect(find.textContaining('No answer came'), findsOneWidget);
    await tester.tap(find.widgetWithText(TextButton, 'Retry'));
    await tester.pumpAndSettle();
    expect(agent.heard, hasLength(2));
    expect(agent.heard.first, agent.heard.last);
    expect(find.text('Where?'), findsOneWidget);
  });

  testWidgets('leaving a talk asks first', (tester) async {
    final agent = await _open(tester);
    agent.replies.add(const AgentReply(draft: _cook, question: 'Where?'));
    await _startTalk(tester);
    await _say(tester, 'cook');
    await tester.tap(find.byIcon(Icons.arrow_back_rounded));
    await tester.pumpAndSettle();
    expect(find.text('The talk is not saved'), findsOneWidget);
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    expect(find.text('Where?'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.arrow_back_rounded));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Leave'));
    await tester.pumpAndSettle();
    expect(find.text('open'), findsOneWidget);
  });
}
