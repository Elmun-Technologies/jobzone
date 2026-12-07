import 'package:flutter/foundation.dart' show debugPrint, kDebugMode;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../application/dismissed_controller.dart';
import '../domain/job.dart';
import '../domain/jobs_repository.dart';
import 'mock_jobs.dart';

/// Reads jobs from the `job_feed` view when Supabase is configured; otherwise
/// serves [mockJobs]. The mock branch is the unit-test substrate only —
/// `bootstrap()` refuses to boot the app without Supabase env.
class JobsRepositoryImpl implements JobsRepository {
  JobsRepositoryImpl(this._ref);

  final Ref _ref;

  bool get _live => Env.hasSupabase;
  SupabaseClient get _client => _ref.read(supabaseClientProvider);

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
    bool recentFirst = true,
  }) async {
    var query = _client.from('job_feed').select().eq('status', 'open');
    final dismissed = await _dismissedIds();
    if (dismissed.isNotEmpty) {
      query = query.not('id', 'in', '(${dismissed.join(',')})');
    }
    // Filters (.eq/.not) must all land before any transform (.order/.limit) —
    // PostgrestFilterBuilder narrows to PostgrestTransformBuilder afterward,
    // which has no .not().
    final rows = await query
        // Active paid promotions float to the top, then by recency.
        .order('boost_active', ascending: false)
        .order('posted_at', ascending: !recentFirst)
        .limit(limit);
    return rows.map<Job>((r) => Job.fromMap(r)).toList();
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
  }) async {
    if (!_live) {
      final all = _boostedFirst(recentFirst ? mockJobs : mockJobs.reversed);
      return all.skip(offset).take(limit).toList();
    }
    var query = _client.from('job_feed').select().eq('status', 'open');
    final dismissed = await _dismissedIds();
    if (dismissed.isNotEmpty) {
      query = query.not('id', 'in', '(${dismissed.join(',')})');
    }
    final rows = await query
        .order('boost_active', ascending: false)
        .order('posted_at', ascending: !recentFirst)
        .range(offset, offset + limit - 1);
    return rows.map<Job>((r) => Job.fromMap(r)).toList();
  }

  @override
  Future<List<Job>> recommended({int limit = 30}) async {
    if (!_live) {
      // Offline demo: stand in with the mock feed (boosted first).
      return _boostedFirst(mockJobs).take(limit).toList();
    }
    // Same shared RPC the web app calls, so both rank identically.
    final rows = (await _client.rpc('recommended_jobs')) as List;
    return rows
        .map<Job>((r) => Job.fromMap(r as Map<String, dynamic>))
        .take(limit)
        .toList();
  }

  @override
  Future<List<Job>> recent({int limit = 10}) async {
    if (!_live) return _boostedFirst(mockJobs).take(limit).toList();
    return _query(limit: limit);
  }

  @override
  Future<List<Job>> suggested({int limit = 10}) async {
    if (!_live) return _boostedFirst(mockJobs.reversed).take(limit).toList();
    // A real ranking against user_preferences lands in a later phase.
    return _query(limit: limit, recentFirst: false);
  }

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
  Future<List<Job>> byCompany(String companyId, {int limit = 20}) async {
    if (!_live) {
      return _boostedFirst(mockJobs.where((j) => j.companyId == companyId));
    }
    final rows = await _client
        .from('job_feed')
        .select()
        .eq('company_id', companyId)
        .eq('status', 'open')
        .order('boost_active', ascending: false)
        .order('posted_at', ascending: false)
        .limit(limit);
    return rows.map<Job>((r) => Job.fromMap(r)).toList();
  }

  @override
  Future<List<Job>> byCategory(String categoryName, {int limit = 50}) async {
    if (!_live) {
      return _boostedFirst(
        mockJobs.where((j) => j.categoryName == categoryName),
      ).take(limit).toList();
    }
    var query = _client
        .from('job_feed')
        .select()
        .eq('status', 'open')
        .eq('category_name', categoryName);
    final dismissed = await _dismissedIds();
    if (dismissed.isNotEmpty) {
      query = query.not('id', 'in', '(${dismissed.join(',')})');
    }
    final rows = await query
        .order('boost_active', ascending: false)
        .order('posted_at', ascending: false)
        .limit(limit);
    return rows.map<Job>((r) => Job.fromMap(r)).toList();
  }

  @override
  Future<Map<String, int>> categoryCounts() async {
    final counts = <String, int>{};
    if (!_live) {
      for (final j in mockJobs) {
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
        .eq('status', 'open');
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
