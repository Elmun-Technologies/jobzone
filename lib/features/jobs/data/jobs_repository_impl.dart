import 'package:flutter/foundation.dart' show debugPrint, kDebugMode;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../geo/domain/local_area.dart';
import '../application/dismissed_controller.dart';
import '../domain/feed_slice.dart';
import '../domain/job.dart';
import '../domain/job_locality.dart';
import '../domain/jobs_repository.dart';
import 'local_job_feed.dart';
import 'mock_jobs.dart';

/// Reads jobs from the `job_feed` view when Supabase is configured; otherwise
/// serves [mockJobs]. The mock branch is the unit-test substrate only —
/// `bootstrap()` refuses to boot the app without Supabase env.
class JobsRepositoryImpl implements JobsRepository {
  JobsRepositoryImpl(this._ref, {SupabaseClient? client})
    : _backend =
          client ??
          (Env.hasSupabase ? _ref.read(supabaseClientProvider) : null);

  final Ref _ref;

  final SupabaseClient? _backend;
  bool get _live => _backend != null;
  SupabaseClient get _client => _backend!;

  /// The caller's "archived" job ids (0052) — excluded from the browse feed
  /// (Home, See-all, category browsing) so a seeker's dismissal actually keeps
  /// a job from resurfacing there. Same table + same exclusion scope the web
  /// app applies (getOpenJobs/getRecentJobs/getJobCount), for one algorithm
  /// across both clients.
  Future<List<String>> _dismissedIds() async {
    final ids = await _ref.read(dismissedControllerProvider.future);
    return ids.toList();
  }

  Future<List<Job>> _query({
    required int limit,
    int offset = 0,
    bool recentFirst = true,
    LocalArea? area,
    String? category,
    String? company,
  }) async {
    if (!_live) {
      final source = mockJobs.where(
        (job) =>
            (category == null || job.categoryName == category) &&
            (company == null ? !job.isDaily : job.companyId == company),
      );
      final ordered = _boostedFirst(
        recentFirst ? source : source.toList().reversed,
      );
      return localFirst(ordered, area).skip(offset).take(limit).toList();
    }
    // Company detail shows the company's complete set of open jobs.
    final dismissed = company == null
        ? await _dismissedIds()
        : const <String>[];
    return discoveryPage(area, (scope) {
      var query =
          (scope == null
                  ? _client.from('job_feed').select()
                  : localJobFeed(_client, scope))
              .eq('status', 'open');
      if (category != null) query = query.eq('category_name', category);
      query = company == null
          ? query.generalJobs()
          : query.eq('company_id', company);
      if (dismissed.isNotEmpty) {
        query = query.not('id', 'in', '(${dismissed.join(',')})');
      }
      final ordered = scope != null
          ? query
          : query
                .order('boost_active', ascending: false)
                .order('posted_at', ascending: !recentFirst)
                .order('id');
      return ordered.range(offset, offset + limit - 1);
    });
  }

  /// Stable sort that floats boosted jobs to the front (offline ordering).
  List<Job> _boostedFirst(Iterable<Job> jobs) {
    final list = jobs.toList();
    final boosted = [
      for (final j in list)
        if (j.isBoosted) j,
    ];
    final rest = [
      for (final j in list)
        if (!j.isBoosted) j,
    ];
    return [...boosted, ...rest];
  }

  @override
  Future<List<Job>> jobsPage({
    required int offset,
    required int limit,
    bool recentFirst = true,
    LocalArea? area,
  }) => _query(
    limit: limit,
    offset: offset,
    recentFirst: recentFirst,
    area: area,
  );

  @override
  Future<List<Job>> recommended({int limit = 30, LocalArea? area}) {
    if (!_live) return _query(limit: limit, area: area);
    return discoveryPage(area, (scope) {
      final query = scope == null
          ? _client.rpc<PostgrestList>('recommended_jobs')
          : localJobFeed(_client, scope, recommendations: true);
      return query.generalJobs().limit(limit);
    });
  }

  @override
  Future<List<Job>> recent({int limit = 10, LocalArea? area}) =>
      _query(limit: limit, area: area);

  @override
  Future<List<Job>> sample(FeedSlice slice) async {
    if (!_live) return const [];
    final cut = randomCut();
    final dismissed = await _dismissedIds();
    var query = _client
        .from('job_feed')
        .select()
        .eq('status', 'open')
        .generalJobs();
    query = cut.up ? query.gte('id', cut.from) : query.lte('id', cut.from);
    if (slice.region case final region?) query = query.eq('region', region);
    if (slice.category case final category?) {
      query = query.eq('category_name', category);
    }
    if (slice.days case final days?) {
      final since = DateTime.now().toUtc().subtract(Duration(days: days));
      query = query.gte('posted_at', since.toIso8601String());
    }
    if (slice.box case final box?) {
      query = query
          .gte('lat', box.minLat)
          .lte('lat', box.maxLat)
          .gte('lng', box.minLng)
          .lte('lng', box.maxLng);
    }
    final rows = await query.order('id', ascending: cut.up).limit(slice.limit);
    return [
      for (final row in rows)
        if (!dismissed.contains(row['id'])) Job.fromMap(row),
    ];
  }

  @override
  Future<List<Job>> suggested({int limit = 10, LocalArea? area}) =>
      _query(limit: limit, recentFirst: false, area: area);

  @override
  Future<Job?> byId(String id) async {
    if (!_live) {
      for (final j in mockJobs) {
        if (j.id == id) return j;
      }
      return null;
    }
    final row = await _client
        .from('job_feed')
        .select()
        .eq('id', id)
        .maybeSingle();
    return row == null ? null : Job.fromMap(row);
  }

  @override
  Future<List<Job>> byIds(Iterable<String> ids) async {
    final wanted = ids.toList();
    if (wanted.isEmpty) return [];
    if (!_live) {
      final byId = {for (final j in mockJobs) j.id: j};
      return [for (final id in wanted) ?byId[id]];
    }
    final rows = await _client.from('job_feed').select().inFilter('id', wanted);
    final byId = {
      for (final r in rows as List)
        (r['id'] as String): Job.fromMap(r as Map<String, dynamic>),
    };
    return [for (final id in wanted) ?byId[id]];
  }

  @override
  Future<List<Job>> bookmarkedByIds(Iterable<String> ids) async {
    final wanted = ids.toList();
    if (wanted.isEmpty) return [];
    final byId = {for (final j in await byIds(wanted)) j.id: j};
    final missing = wanted.where((id) => !byId.containsKey(id)).toSet();
    if (missing.isNotEmpty && _live) {
      // Whatever `job_feed` withheld is a vacancy that has left the market. The
      // definer view (0080) carries just enough to render the row — the saved
      // list shows it with a closed marker rather than dropping it silently.
      byId.addAll(await _closedBookmarksByIds(missing));
    }
    // Keep the caller's order: bookmarks arrive newest-saved first.
    return [for (final id in wanted) ?byId[id]];
  }

  /// Minimal [Job] stand-ins for saved vacancies no longer in `job_feed`,
  /// read from the `my_bookmarked_jobs` definer view (0080).
  Future<Map<String, Job>> _closedBookmarksByIds(Set<String> ids) async {
    try {
      final rows = await _client
          .from('my_bookmarked_jobs')
          .select('id, title, status, company_name')
          .inFilter('id', ids.toList());
      return {
        for (final r in rows as List)
          (r['id'] as String): Job(
            id: r['id'] as String,
            title: (r['title'] ?? '') as String,
            companyId: '',
            companyName: (r['company_name'] ?? '') as String,
            status: (r['status'] ?? 'closed') as String,
          ),
      };
    } catch (e) {
      // A DB behind on 0080 has no such view. Degrade to the old behaviour
      // (the row is dropped) rather than failing the whole list.
      if (kDebugMode) debugPrint('my_bookmarked_jobs lookup failed: $e');
      return const {};
    }
  }

  @override
  Future<List<Job>> byCompany(
    String companyId, {
    int limit = 20,
    LocalArea? area,
  }) => _query(limit: limit, company: companyId, area: area);

  @override
  Future<List<Job>> byCategory(
    String categoryName, {
    int limit = 50,
    LocalArea? area,
  }) => _query(limit: limit, category: categoryName, area: area);

  @override
  Future<Map<String, int>> categoryCounts() async {
    final counts = <String, int>{};
    if (!_live) {
      for (final j in mockJobs) {
        if (j.isDaily) continue;
        final c = j.categoryName;
        if (c != null && c.isNotEmpty) counts[c] = (counts[c] ?? 0) + 1;
      }
      return counts;
    }
    // Counted in Postgres (0099 `feed_category_counts`): a row tally is
    // capped at PostgREST's max-rows (1000), so past a thousand open
    // vacancies every card undercounted. The count must still exclude this
    // user's dismissed jobs, to match what byCategory() shows when tapped.
    final dismissed = await _dismissedIds();
    try {
      final rows = await _client.rpc('feed_category_counts') as List<dynamic>;
      for (final r in rows) {
        final m = r as Map<String, dynamic>;
        final c = m['category_name'] as String?;
        final n = m['open_jobs'];
        final count = n is num ? n.toInt() : int.tryParse('$n') ?? 0;
        if (c != null && c.isNotEmpty) counts[c] = count;
      }
      if (dismissed.isNotEmpty) {
        final hidden = await _client
            .from('job_feed')
            .select('category_name')
            .eq('status', 'open')
            .generalJobs()
            .inFilter('id', dismissed);
        for (final r in hidden) {
          final c = r['category_name'] as String?;
          final n = c == null ? null : counts[c];
          if (n != null) counts[c!] = n > 0 ? n - 1 : 0;
        }
      }
      return counts;
    } on PostgrestException {
      // The migration is not applied yet: fall back to the row tally.
      counts.clear();
    }
    var query = _client
        .from('job_feed')
        .select('category_name')
        .eq('status', 'open')
        .generalJobs();
    if (dismissed.isNotEmpty) {
      query = query.not('id', 'in', '(${dismissed.join(',')})');
    }
    final rows = await query.limit(1000);
    for (final r in rows) {
      final c = r['category_name'] as String?;
      if (c != null && c.isNotEmpty) counts[c] = (counts[c] ?? 0) + 1;
    }
    return counts;
  }
}

final jobsRepositoryProvider = Provider<JobsRepository>(
  (ref) => JobsRepositoryImpl(ref),
);
