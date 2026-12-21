import 'dart:async';
import 'dart:convert';
import 'dart:ui' show AppLifecycleState;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/features/applications/application/applications_controller.dart';
import 'package:jobzone/features/applications/domain/application.dart';
import 'package:jobzone/features/commute/application/home_point_controller.dart';
import 'package:jobzone/features/commute/domain/home_point.dart';
import 'package:jobzone/features/feed/application/feed_resume.dart';
import 'package:jobzone/features/feed/application/for_you_providers.dart';
import 'package:jobzone/features/feed/domain/for_you.dart';
import 'package:jobzone/features/jobs/application/dismissed_controller.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/shared/enums/enums.dart';
import 'package:shared_preferences/shared_preferences.dart';

List<Job> _jobs() => [
  for (var i = 0; i < 25; i++)
    Job(
      id: 'id-$i',
      title: 'Job $i',
      companyId: '',
      companyName: i.isOdd ? ' SHOP ' : 'Shop ${i ~/ 2}',
      categoryName: 'trade-${i % 4}',
      lat: 41.31,
      lng: 69.35,
    ),
];

ProviderContainer _container(SharedPreferences prefs, {List<Job>? pool}) {
  final container = ProviderContainer(
    overrides: [
      sharedPreferencesProvider.overrideWithValue(prefs),
      forYouPoolProvider.overrideWith((ref) async => pool ?? _jobs()),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  test('resume needs 30 minutes hidden or paused and consumes the break', () {
    final gate = FeedResume();
    final start = DateTime.utc(2026);
    bool event(AppLifecycleState state, int minute) =>
        gate.shouldRefresh(state, start.add(Duration(minutes: minute)));
    expect(event(AppLifecycleState.inactive, 0), isFalse);
    expect(event(AppLifecycleState.resumed, 50), isFalse);
    expect(event(AppLifecycleState.paused, 51), isFalse);
    expect(event(AppLifecycleState.resumed, 80), isFalse);
    expect(event(AppLifecycleState.hidden, 100), isFalse);
    expect(event(AppLifecycleState.paused, 101), isFalse);
    expect(event(AppLifecycleState.inactive, 129), isFalse);
    expect(event(AppLifecycleState.resumed, 130), isTrue);
    expect(event(AppLifecycleState.resumed, 160), isFalse);
  });

  test(
    'saves and a late location leave the draw in place until next visit',
    () async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final scope = _container(prefs);
      final first = await scope.read(forYouJobsProvider.future);
      expect(first, hasLength(8));
      scope.read(interestsProvider.notifier).record('trade-2', ForYou.save);
      await scope.read(homePointProvider.notifier).set(const HomePoint(41, 69));
      expect(await scope.read(forYouJobsProvider.future), same(first));
      scope.read(feedSeedProvider.notifier).next();
      final next = await scope.read(forYouJobsProvider.future);
      final firstIds = first.map((j) => j.id).toSet();
      expect(next.where((j) => firstIds.contains(j.id)), isEmpty);
      expect(scope.read(feedSeedProvider), 2);
      final relaunched = _container(prefs);
      final third = await relaunched.read(forYouJobsProvider.future);
      expect(relaunched.read(feedSeedProvider), 3);
      final nextIds = next.map((j) => j.id).toSet();
      expect(third.where((j) => nextIds.contains(j.id)), isEmpty);
      relaunched.read(feedSeedProvider.notifier).next();
      await relaunched.read(forYouJobsProvider.future);
      final history = jsonDecode(prefs.getString(CacheKeys.feedSeen)!) as List;
      expect(history.map((e) => e[0]), [2, 3, 4]);
      expect(history.last[1], hasLength(8));
    },
  );

  test(
    'application history never blocks first paint and filters the next draw only',
    () async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final jobs = _jobs().take(3).toList();
      final history = Completer<List<Application>>();
      var requests = 0;
      final scope = ProviderContainer(
        overrides: [
          sharedPreferencesProvider.overrideWithValue(prefs),
          forYouPoolProvider.overrideWith((ref) async => jobs),
          applicationsControllerProvider.overrideWithBuild((_, _) {
            requests++;
            return history.future;
          }),
        ],
      );
      addTearDown(scope.dispose);

      final first = await scope.read(forYouJobsProvider.future);
      expect(first, hasLength(3));
      expect(requests, 1);
      history.complete([
        Application(
          id: 'application',
          job: jobs.first,
          status: ApplicationStatus.submitted,
          appliedAt: DateTime.utc(2026),
        ),
      ]);
      await scope.read(applicationsControllerProvider.future);
      expect(scope.read(hasAppliedProvider(jobs.first.id)), isTrue);
      expect(await scope.read(forYouJobsProvider.future), same(first));

      scope.read(feedSeedProvider.notifier).next();
      final refreshed = await scope.read(forYouJobsProvider.future);
      expect(refreshed.map((j) => j.id), unorderedEquals(['id-1', 'id-2']));
      expect(requests, 1);
    },
  );

  test(
    'expired, closed, duplicate and archived jobs stay out of a fresh draw',
    () async {
      SharedPreferences.setMockInitialValues({
        CacheKeys.dismissedJobs: <String>['id-0'],
      });
      final jobs = _jobs();
      final scope = _container(
        await SharedPreferences.getInstance(),
        pool: [
          jobs[0],
          jobs[1].copyWith(status: 'closed'),
          jobs[2].copyWith(expiresAt: DateTime.utc(2020)),
          jobs[3],
          jobs[3],
        ],
      );
      await scope.read(dismissedControllerProvider.future);
      final shown = await scope.read(forYouJobsProvider.future);
      expect(shown.map((j) => j.id), ['id-3']);
    },
  );

  test(
    'old and malformed history cannot hide the remaining valid jobs',
    () async {
      SharedPreferences.setMockInitialValues({
        CacheKeys.feedVisits: 4,
        CacheKeys.feedSeen: jsonEncode([
          [],
          null,
          [2, 5],
          [
            4,
            ['id-4', 'id-7', 1],
          ],
        ]),
      });
      final scope = _container(await SharedPreferences.getInstance());
      final jobs = await scope.read(forYouJobsProvider.future);
      expect(jobs, hasLength(8));
      expect(jobs.map((j) => j.id), isNot(contains('id-4')));
      expect(jobs.map((j) => j.id), isNot(contains('id-7')));
    },
  );
}
