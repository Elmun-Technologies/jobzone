import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/employer/data/candidate_hunt_repository.dart';
import 'package:jobzone/features/employer/data/employer_jobs_repository.dart';
import 'package:jobzone/features/employer/domain/candidate_hunt.dart';
import 'package:jobzone/features/employer/presentation/hunt/candidate_hunt_page.dart';
import 'package:jobzone/features/employer/presentation/jobs/my_jobs_page.dart';
import 'package:jobzone/features/geo/application/local_area_controller.dart';
import 'package:jobzone/features/geo/domain/local_area.dart';
import 'package:jobzone/features/geo/presentation/local_area_picker.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

const _candidate = HuntCandidate(
  id: 'candidate',
  name: 'Dilnoza',
  headline: 'Driver',
  desiredArea: 'Andijon · Asaka',
  score: 10,
  roleMatch: true,
  skillsMatched: 2,
  verified: true,
  location: HuntLocation.districtOrCity,
);

class _Repo extends CandidateHuntRepository {
  _Repo() : super(null);

  HuntVacancy? job = const HuntVacancy(title: 'Driver', area: 'Andijon');
  List<HuntCandidate> people = [_candidate];
  bool failRead = false;
  final queries = <HuntQuery>[];
  final invites = <(String, String)>[];
  Future<HuntInviteResult> Function() respond = () async => const HuntInvited();

  @override
  Future<HuntVacancy?> vacancy(String jobId) async => job;

  @override
  Future<List<HuntCandidate>> candidates(HuntQuery query) async {
    queries.add(query);
    if (failRead) throw Exception('private message');
    return people;
  }

  @override
  Future<HuntInviteResult> invite(String jobId, String candidateId) {
    invites.add((jobId, candidateId));
    return respond();
  }
}

Future<void> _open(
  WidgetTester tester,
  _Repo repo, {
  bool fromJobs = false,
  String language = 'en',
  double scale = 1,
}) async {
  const active = Job(
    id: 'job',
    title: 'Driver',
    companyId: 'co',
    companyName: 'Co',
  );
  final router = GoRouter(
    initialLocation: fromJobs
        ? Routes.employerJobs
        : Routes.employerJobMatches('job'),
    routes: [
      GoRoute(path: Routes.employerJobs, builder: (_, _) => const MyJobsPage()),
      GoRoute(
        path: '/employer/jobs/:id/matches',
        builder: (_, state) =>
            CandidateHuntPage(jobId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: Routes.employerPlans,
        builder: (_, _) => const Scaffold(body: Text('Plan selector')),
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        candidateHuntRepositoryProvider.overrideWithValue(repo),
        localAreaProvider.overrideWithValue(
          const LocalArea(
            region: 'Toshkent shahri',
            district: 'Chilonzor',
            lat: 41.23,
            lng: 69.17,
          ),
        ),
        myJobsProvider(null).overrideWith(
          (ref) async => [
            active,
            active.copyWith(status: 'draft'),
            active.copyWith(status: 'closed'),
          ],
        ),
      ],
      child: MaterialApp.router(
        theme: AppTheme.light(),
        routerConfig: router,
        locale: Locale(language),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _confirm(WidgetTester tester) async {
  await tester.tap(find.text('Invite').first);
  await tester.pumpAndSettle();
  expect(
    find.text('Dilnoza will receive a notification about “Driver”.'),
    findsOneWidget,
  );
  await tester.tap(find.widgetWithText(TextButton, 'Invite'));
}

void main() {
  testWidgets('open vacancies lead to ranked candidates and a local filter', (
    tester,
  ) async {
    final repo = _Repo()
      ..people.add(const HuntCandidate(id: 'other', name: 'Other', score: 3));
    await _open(tester, repo, fromJobs: true);
    expect(find.text('Find candidates'), findsOneWidget);
    await tester.tap(find.text('Find candidates'));
    await tester.pumpAndSettle();
    expect(repo.queries.single, (jobId: 'job', region: null, district: null));
    expect(find.byType(LocalAreaPicker), findsNothing);
    expect(find.text('Match · 10/11'), findsOneWidget);
    expect(find.text('Same district or city'), findsOneWidget);
    expect(find.text('Matching skills · 2'), findsOneWidget);
    expect(find.text('Relevant role or experience'), findsOneWidget);
    expect(find.text('Preferred work area · Andijon · Asaka'), findsOneWidget);
    expect(find.text('Other'), findsOneWidget);
    await tester.tap(find.text('Local matches only'));
    await tester.pumpAndSettle();
    expect(find.text('Candidates · 1'), findsOneWidget);
    expect(find.text('Other'), findsNothing);
    expect(repo.queries, hasLength(1));
  });

  testWidgets(
    'an unlocated vacancy uses the selected area without coordinates',
    (tester) async {
      final repo = _Repo()..job = const HuntVacancy(title: 'Driver');
      await _open(tester, repo);
      expect(repo.queries.single, (
        jobId: 'job',
        region: 'Toshkent shahri',
        district: 'Chilonzor',
      ));
      expect(find.byType(LocalAreaPicker), findsOneWidget);
      expect(find.textContaining('41.23'), findsNothing);
      expect(find.textContaining('69.17'), findsNothing);
    },
  );

  testWidgets(
    'cancellation and an in-flight invitation never show a false completion',
    (tester) async {
      final reply = Completer<HuntInviteResult>();
      final repo = _Repo()..respond = () => reply.future;
      await _open(tester, repo);
      await tester.tap(find.text('Invite'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(repo.invites, isEmpty);
      await _confirm(tester);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 350));
      expect(repo.invites, [('job', 'candidate')]);
      expect(find.text('Invited'), findsNothing);
      expect(
        tester.widget<JzPrimaryButton>(find.byType(JzPrimaryButton)).loading,
        isTrue,
      );
      reply.complete(const HuntInvited());
      await tester.pumpAndSettle();
      expect(find.text('Invited'), findsOneWidget);
      expect(find.text('Invite'), findsNothing);
      expect(repo.invites, hasLength(1));
    },
  );

  testWidgets(
    'monthly invitation limit offers plans and never reports success',
    (tester) async {
      final repo = _Repo()..respond = () async => const HuntLimit(5);
      await _open(tester, repo);
      await _confirm(tester);
      await tester.pumpAndSettle();
      expect(
        find.text('You have used all 5 invitations for this month.'),
        findsOneWidget,
      );
      expect(find.text('Invited'), findsNothing);
      await tester.tap(find.text('Plans'));
      await tester.pumpAndSettle();
      expect(find.text('Plan selector'), findsOneWidget);
    },
  );

  testWidgets('read and write errors stay private and allow a retry', (
    tester,
  ) async {
    final repo = _Repo()..failRead = true;
    await _open(tester, repo);
    expect(find.text('No matches yet'), findsNothing);
    expect(find.textContaining('private message'), findsNothing);
    repo.failRead = false;
    await tester.tap(find.byIcon(Icons.refresh_rounded).last);
    await tester.pumpAndSettle();
    repo.respond = () async => throw StateError('private write details');
    await _confirm(tester);
    await tester.pumpAndSettle();
    expect(find.textContaining('private write details'), findsNothing);
    expect(find.text('Invited'), findsNothing);
    expect(find.text('Invite'), findsOneWidget);
    expect(find.byType(SnackBar), findsOneWidget);
  });

  testWidgets('unauthorized or closed vacancies do not request candidates', (
    tester,
  ) async {
    final repo = _Repo()..job = null;
    await _open(tester, repo);
    expect(repo.queries, isEmpty);
    expect(find.text('Invite'), findsNothing);
    expect(find.textContaining('own active vacancies'), findsOneWidget);
  });

  testWidgets('a candidate who became unavailable disappears without success', (
    tester,
  ) async {
    final repo = _Repo();
    repo.respond = () async {
      repo.people.clear();
      return const HuntUnavailable(vacancy: false);
    };
    await _open(tester, repo);
    await _confirm(tester);
    await tester.pumpAndSettle();
    expect(find.text('Invited'), findsNothing);
    expect(find.text('Dilnoza'), findsNothing);
    expect(find.text('No matches yet'), findsOneWidget);
    expect(repo.queries, hasLength(2));
  });

  testWidgets('local filtering can always be undone after an empty match', (
    tester,
  ) async {
    final repo = _Repo()
      ..people = [const HuntCandidate(id: 'other', name: 'Other', score: 3)];
    await _open(tester, repo);
    await tester.tap(find.text('Local matches only'));
    await tester.pumpAndSettle();
    expect(find.text('No matches yet'), findsOneWidget);
    expect(find.text('Other'), findsNothing);
    await tester.tap(find.text('Local matches only'));
    await tester.pumpAndSettle();
    expect(find.text('Other'), findsOneWidget);
    expect(repo.queries, hasLength(1));
  });

  for (final language in ['uz', 'ru']) {
    testWidgets('narrow layout and enlarged text in $language', (tester) async {
      await tester.binding.setSurfaceSize(const Size(320, 680));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await _open(tester, _Repo(), language: language, scale: 1.65);
      await tester.scrollUntilVisible(find.byType(JzPrimaryButton), 200);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.byType(JzPrimaryButton), findsOneWidget);
    });
  }
}
