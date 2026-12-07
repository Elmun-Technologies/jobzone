import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/storage/local_cache.dart';
import '../../commute/application/home_point_controller.dart';
import '../../jobs/application/jobs_providers.dart';
import '../../jobs/data/jobs_repository_impl.dart';
import '../../jobs/domain/job.dart';
import '../domain/for_you.dart';

SharedPreferences? _prefsOf(Ref ref) {
  try {
    return ref.read(sharedPreferencesProvider);
  } catch (_) {
    return null; // widget tests without a prefs override
  }
}

/// The seeker's interest per category, built from what they open, save,
/// apply to and archive on this device. Nothing leaves the phone.
class InterestsController extends Notifier<Map<String, InterestEntry>> {
  @override
  Map<String, InterestEntry> build() {
    final raw = _prefsOf(ref)?.getString(CacheKeys.interestSignals);
    if (raw == null) return const {};
    try {
      final m = jsonDecode(raw) as Map<String, dynamic>;
      return {
        for (final e in m.entries)
          e.key: InterestEntry(
            ((e.value as List)[0] as num).toDouble(),
            ((e.value as List)[1] as num).toInt(),
          ),
      };
    } catch (_) {
      return const {};
    }
  }

  /// Adds one event (`ForYou.view` / `save` / `apply` / `dismiss`).
  void record(String? category, double delta) {
    if (category == null || category.isEmpty) return;
    final now = DateTime.now().millisecondsSinceEpoch;
    final next = {
      ...state,
      category: bumpInterest(state[category], delta, now),
    };
    state = next;
    _prefsOf(ref)?.setString(
      CacheKeys.interestSignals,
      jsonEncode({
        for (final e in next.entries) e.key: [e.value.weight, e.value.atMs],
      }),
    );
  }
}

final interestsProvider =
    NotifierProvider<InterestsController, Map<String, InterestEntry>>(
      InterestsController.new,
    );

/// The visit number: one per app launch, plus one per pull-to-refresh. It
/// seeds the feed's shuffle, so each visit draws a different order.
class FeedSeedController extends Notifier<int> {
  @override
  int build() {
    final prefs = _prefsOf(ref);
    final next = (prefs?.getInt(CacheKeys.feedVisits) ?? 0) + 1;
    prefs?.setInt(CacheKeys.feedVisits, next);
    return next;
  }

  void next() {
    state = state + 1;
    _prefsOf(ref)?.setInt(CacheKeys.feedVisits, state);
  }
}

final feedSeedProvider = NotifierProvider<FeedSeedController, int>(
  FeedSeedController.new,
);

/// The pool the personal feed draws from: the newest open jobs plus the
/// résumé matches.
final forYouPoolProvider = FutureProvider<List<Job>>((ref) async {
  final recent = await ref.watch(jobsRepositoryProvider).recent(limit: 60);
  List<Job> matched;
  try {
    matched = await ref.watch(recommendedJobsProvider.future);
  } catch (_) {
    matched = const [];
  }
  final byId = <String, Job>{for (final j in recent) j.id: j};
  for (final j in matched) {
    byId.putIfAbsent(j.id, () => j);
  }
  return byId.values.toList();
});

/// "Siz uchun": the pool ranked by interest, distance, freshness and salary,
/// shuffled per visit, with the last visits' leaders pushed down.
final forYouJobsProvider = FutureProvider<List<Job>>((ref) async {
  final seed = ref.watch(feedSeedProvider);
  final home = ref.watch(homePointProvider);
  final pool = await ref.watch(forYouPoolProvider.future);
  // Read, not watch: a save or an open mid-visit must not reshuffle the
  // screen under the seeker's thumb. It counts from the next visit.
  final interests = ref.read(interestsProvider);
  final prefs = _prefsOf(ref);

  // Seen history: [[seed, [ids…]], …] for the last visits.
  var history = <List<dynamic>>[];
  try {
    final raw = prefs?.getString(CacheKeys.feedSeen);
    if (raw != null) {
      history = (jsonDecode(raw) as List).cast<List<dynamic>>();
    }
  } catch (_) {}
  final seen = <String>{
    for (final h in history)
      if (h[0] != seed) ...(h[1] as List).cast<String>(),
  };

  final ranked = rankForYou(
    [
      for (final j in pool)
        ForYouItem(
          id: j.id,
          category: j.categoryName,
          km: home?.kmTo(j.lat, j.lng),
          postedAt: j.postedAt,
          hasSalary: j.salaryMin != null || j.salaryMax != null,
        ),
    ],
    seed: seed,
    interests: interests,
    seen: seen,
    nowMs: DateTime.now().millisecondsSinceEpoch,
  );
  final byId = {for (final j in pool) j.id: j};
  final out = [for (final id in ranked.take(8)) byId[id]!];

  final kept = [
    for (final h in history)
      if (h[0] != seed) h,
  ];
  final nextHistory = [
    ...kept.skip(
      kept.length >= ForYou.seenVisits
          ? kept.length - ForYou.seenVisits + 1
          : 0,
    ),
    [seed, out.take(ForYou.head).map((j) => j.id).toList()],
  ];
  await prefs?.setString(CacheKeys.feedSeen, jsonEncode(nextHistory));
  return out;
});
