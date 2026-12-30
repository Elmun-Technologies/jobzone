import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/features/commute/domain/home_point.dart';
import 'package:jobzone/features/feed/application/for_you_providers.dart';
import 'package:jobzone/features/feed/domain/feed_slices.dart';
import 'package:jobzone/features/feed/domain/for_you.dart';
import 'package:jobzone/features/geo/application/local_area_controller.dart';
import 'package:jobzone/features/geo/domain/local_area.dart';
import 'package:jobzone/features/jobs/data/jobs_repository_impl.dart';
import 'package:jobzone/features/jobs/domain/feed_slice.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/domain/jobs_repository.dart';
import 'package:shared_preferences/shared_preferences.dart';

Job _job(String id) => Job(id: id, title: id, companyId: id, companyName: id);

class _Jobs implements JobsRepository {
  _Jobs({this.broken = false});
  final bool broken;
  final slices = <FeedSlice>[];

  @override
  Future<List<Job>> recent({int limit = 10, LocalArea? area}) async => [
    _job('newest'),
  ];

  @override
  Future<List<Job>> recommended({int limit = 30, LocalArea? area}) async => [
    _job('match'),
  ];

  @override
  Future<List<Job>> sample(FeedSlice slice) async {
    slices.add(slice);
    if (broken) throw StateError('offline');
    return [_job('older-${slices.length}')];
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  final now = DateTime.utc(2026, 12, 30).millisecondsSinceEpoch;

  test('a stranger gets this week and the whole feed', () {
    final slices = feedSlices(
      area: null,
      home: null,
      interests: const {},
      nowMs: now,
    );
    expect(slices.map((s) => s.days), [7, null]);
  });

  test('liked trades are added strongest first, faded ones are not', () {
    final interests = {
      'Sales': InterestEntry(2, now),
      'Drivers': InterestEntry(6, now),
      'Cleaning': InterestEntry(3, now),
      'Security': InterestEntry(3, now - 365 * 86400000),
    };
    expect(leadingTrades(interests, now), ['Drivers', 'Cleaning']);
  });

  test('the region holds and home leaves only as a coarse square', () {
    List<FeedSlice> near(double lat, double lng) => feedSlices(
      area: const LocalArea(region: 'Buxoro'),
      home: HomePoint(lat, lng),
      interests: const {},
      nowMs: now,
    );
    final slices = near(39.7712, 64.4211);
    expect(slices.take(2).map((s) => s.region), ['Buxoro', 'Buxoro']);
    expect(slices.last.box!.minLat, near(39.7708, 64.4207).last.box!.minLat);
  });

  test('a cut near either end reads towards the longer side', () {
    for (var seed = 0; seed < 50; seed++) {
      final cut = randomCut(Random(seed));
      expect(cut.from, hasLength(36));
      expect(cut.up, int.parse(cut.from[0], radix: 16) < 8);
    }
  });

  for (final broken in [false, true]) {
    test(
      'the pool ${broken ? 'survives failed' : 'includes'} samples',
      () async {
        SharedPreferences.setMockInitialValues({});
        final prefs = await SharedPreferences.getInstance();
        final jobs = _Jobs(broken: broken);
        final scope = ProviderContainer(
          overrides: [
            sharedPreferencesProvider.overrideWithValue(prefs),
            localAreaProvider.overrideWith((ref) => null),
            jobsRepositoryProvider.overrideWithValue(jobs),
          ],
        );
        addTearDown(scope.dispose);
        final pool = await scope.read(forYouPoolProvider.future);
        expect(jobs.slices, hasLength(2));
        expect(pool.map((j) => j.id), [
          'newest',
          'match',
          if (!broken) ...['older-1', 'older-2'],
        ]);
      },
    );
  }
}
