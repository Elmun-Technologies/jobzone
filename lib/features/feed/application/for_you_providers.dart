import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/storage/local_cache.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../applications/application/applications_controller.dart';
import '../../commute/application/home_point_controller.dart';
import '../../geo/application/local_area_controller.dart';
import '../../jobs/application/dismissed_controller.dart';
import '../../jobs/application/jobs_providers.dart';
import '../../jobs/data/jobs_repository_impl.dart';
import '../../jobs/domain/feed_slice.dart';
import '../../jobs/domain/job.dart';
import '../../jobs/domain/job_locality.dart';
import '../domain/feed_slices.dart';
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
  late String _key;

  @override
  Map<String, InterestEntry> build() {
    _key = CacheKeys.forUser(
      CacheKeys.interestSignals,
      ref.watch(currentUserIdProvider),
    );
    final raw = _prefsOf(ref)?.getString(_key);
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
      _key,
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

/// One seed per launch, long break or explicit refresh. Pushing a job
/// detail page and returning leaves this process-scoped seed intact.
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

/// Both candidate sets are ranked locally before their server-side limits.
final forYouPoolProvider = FutureProvider<List<Job>>((ref) async {
  // Snapshot matches once. Changes to a résumé or a bookmark while the
  // carousel is open should not move its cards under the reader's finger.
  final matches = ref
      .read(recommendedJobsProvider.future)
      .onError((_, _) => const <Job>[]);
  final jobs = ref.watch(jobsRepositoryProvider);
  final area = ref.watch(localAreaProvider);
  final slices = feedSlices(
    area: area,
    home: ref.read(homePointProvider),
    interests: ref.read(interestsProvider),
    nowMs: DateTime.now().millisecondsSinceEpoch,
  );
  // The newest vacancies, and a fresh cut through all the others: without it
  // every visit between two imports drew from the same sixty.
  Future<List<Job>> sample(FeedSlice slice) async {
    try {
      return await jobs.sample(slice).timeout(_samplePatience);
    } catch (_) {
      return const []; // Slow or failed: only the choice gets narrower.
    }
  }

  final (recent, samples) = await (
    jobs.recent(limit: 60, area: area),
    Future.wait(slices.map(sample)),
  ).wait;
  return [...recent, ...await matches, for (final part in samples) ...part];
});

/// The first draw waits no longer than this for the wider choice.
const _samplePatience = Duration(milliseconds: 2500);

/// Old installations stored just the first six ids. Both formats are
/// [seed, ids] pairs; ignore corrupt entries instead of losing the feed.
Map<int, List<String>> _pastDraws(
  SharedPreferences? prefs,
  String key,
  int seed,
) {
  final history = <int, List<String>>{};
  try {
    final raw = prefs?.getString(key);
    if (raw == null) return history;
    final decoded = jsonDecode(raw);
    if (decoded is! List) return history;
    for (final row in decoded) {
      if (row case [int visit, List ids] when visit != seed) {
        history[visit] = ids.whereType<String>().toList();
      }
    }
  } on FormatException {
    // A failed cache read should act like a first visit.
  }
  return history;
}

/// "Siz uchun": the pool ranked by interest, distance, freshness and salary,
/// shuffled per visit, with the last visits' leaders pushed down.
final forYouJobsProvider = FutureProvider<List<Job>>((ref) async {
  final seenKey = CacheKeys.forUser(
    CacheKeys.feedSeen,
    ref.watch(currentUserIdProvider),
  );
  final seed = ref.watch(feedSeedProvider);
  final area = ref.watch(localAreaProvider);
  // Home distance and interests are snapshots within an area. Only an area
  // change or a new visit rebuilds the draw, not a late commute estimate.
  ref.read(homePointProvider);
  // Start the same request that powers QuickApplyButton, without waiting
  // for the application history before showing the first jobs.
  ref.read(applicationsControllerProvider);
  final pool = await ref.watch(forYouPoolProvider.future);
  if (!ref.mounted) return const [];
  final home = ref.read(homePointProvider);
  final interests = ref.read(interestsProvider);
  // Snapshot the exclusions so a successful application stays visible on
  // its card until the next draw, when the vacancy leaves recommendations.
  final excluded = <String>{
    ...?ref.read(dismissedControllerProvider).value,
    ...?ref.read(applicationsControllerProvider).value?.map((a) => a.job.id),
  };
  final prefs = _prefsOf(ref);
  final history = _pastDraws(prefs, seenKey, seed);
  final seen = history.values.expand((ids) => ids).toSet();
  final previous = history.values.lastOrNull?.toSet() ?? const <String>{};
  final byId = <String, Job>{};
  final now = DateTime.now();
  for (final job in pool) {
    if (job.status == 'open' &&
        !job.isDaily &&
        (job.expiresAt?.isAfter(now) ?? true) &&
        !excluded.contains(job.id)) {
      byId.putIfAbsent(job.id, () => job);
    }
  }
  // Rotate inside each locality band. A large supply elsewhere or a
  // previously shown local job must not erase the user's area preference.
  final ranked = [
    for (final group in localityGroups(byId.values, area))
      ...rankForYou(
        [
          for (final j in group)
            ForYouItem(
              id: j.id,
              category: j.categoryName,
              companyKey: j.companyId.trim().isNotEmpty
                  ? j.companyId.trim()
                  : j.companyName.trim().toLowerCase(),
              km: home?.kmTo(j.lat, j.lng),
              postedAt: j.postedAt,
              hasSalary: j.salaryMin != null || j.salaryMax != null,
            ),
        ],
        seed: seed,
        interests: interests,
        seen: seen,
        previous: previous,
        nowMs: now.millisecondsSinceEpoch,
      ),
  ];
  final shown = ranked.take(8).toList();
  if (shown.isNotEmpty) {
    history[seed] = shown;
    while (history.length > ForYou.seenVisits) {
      history.remove(history.keys.first);
    }
    await prefs?.setString(
      seenKey,
      jsonEncode([
        for (final e in history.entries) [e.key, e.value],
      ]),
    );
  }
  return [for (final id in shown) byId[id]!];
});
