import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../../core/utils/search_term.dart';
import '../../../shared/options/option_lists.dart';
import '../../commute/application/home_point_controller.dart';
import '../../geo/domain/local_area.dart';
import '../../jobs/application/dismissed_controller.dart';
import '../../jobs/data/local_job_feed.dart';
import '../../jobs/data/mock_jobs.dart';
import '../../jobs/domain/job.dart';
import '../../jobs/domain/job_locality.dart';
import '../domain/commute_filter.dart';
import '../domain/search_filters.dart';

/// Runs job search against the `job_feed` view (Postgres) when Supabase is
/// configured — the same source the home/category feeds read, so a freshly
/// posted vacancy is searchable immediately and every facet filters reliably
/// without a Meilisearch reindex. Offline it filters [mockJobs] locally.
class SearchRepository {
  SearchRepository(this._ref, {SupabaseClient? client})
    : _backend =
          client ??
          (Env.hasSupabase ? _ref.read(supabaseClientProvider) : null);

  final SupabaseClient? _backend;

  final Ref _ref;

  // Matches the filter page's salary slider ceiling; at/above it the upper
  // bound means "no maximum", so we skip the filter (mirrors the mock).
  static const int _salaryCeil = 30000000;
  static const int _distancePool = 200;

  // 0130's search view adds folded text only to keyword reads.
  String _feedFor(SearchFilters filters) =>
      filters.query.trim().isEmpty ? 'job_feed' : 'job_search_feed';

  Future<List<Job>> search(SearchFilters filters, {LocalArea? area}) async {
    final scope = filters.useLocalOrder ? area : null;
    if (_backend == null) {
      return localFirst(_filterMock(filters), scope).toList();
    }
    return _searchViaFeed(filters, scope);
  }

  /// Exact number of open vacancies matching [filters] — a HEAD-only count
  /// (no rows fetched) that powers the filter page's live "N vakansiya"
  /// preview. Shares [_applyFilters] with [search] so the previewed count can
  /// never drift from the results it promises.
  Future<int> count(SearchFilters filters) async {
    if (_backend == null) return _filterMock(filters).length;
    final home = _ref.read(homePointProvider);
    if (filters.radiusKm != null && home != null) {
      // The box over-counts its corners, so a radius count reads the
      // candidates' coordinates (no other columns) and measures exactly —
      // the preview must equal what "show" then lists.
      final candidates = await _applyFilters(
        _backend
            .from(_feedFor(filters))
            .select('id, lat, lng')
            .eq('status', 'open'),
        filters,
      );
      final rows = await _ordered(
        candidates,
        filters,
        stable: true,
      ).limit(_distancePool);
      final r = filters.radiusKm!.toDouble();
      return rows
          .where(
            (m) =>
                (home.kmTo(
                      (m['lat'] as num?)?.toDouble(),
                      (m['lng'] as num?)?.toDouble(),
                    ) ??
                    double.infinity) <=
                r,
          )
          .length;
    }
    final q = await _applyFilters(
      _backend
          .from(_feedFor(filters))
          .count(CountOption.exact)
          .eq('status', 'open'),
      filters,
    );
    return await q;
  }

  Future<List<Job>> _searchViaFeed(SearchFilters f, LocalArea? area) async {
    final client = _backend!;
    final home = _ref.read(homePointProvider);
    final byDistance = commuteBox(f, home) != null;
    final jobs = await discoveryPage(area, (scope) async {
      final source = scope == null
          ? client.from(_feedFor(f)).select()
          : localJobFeed(client, scope);
      final q = await _applyFilters(source.eq('status', 'open'), f);
      final ordered = scope == null ? _ordered(q, f, stable: byDistance) : q;
      return ordered.limit(byDistance ? _distancePool : 60);
    });
    return applyCommute(jobs, f, home);
  }

  /// The map is for exploring the country, independent of the list's
  /// preferred area. Keep the payload to the fields used by pins and cards.
  Future<({List<Job> jobs, int? nextOffset})> mapPage(
    SearchFilters f,
    int offset, {
    int pageSize = 1000,
  }) async {
    if (_backend == null) {
      return (jobs: _filterMock(f), nextOffset: null);
    }
    const columns =
        'id,title,company_id,company_name,company_logo_url,'
        'category_name,location,country,city,region,district,lat,lng,map_lat,map_lng,source_name,'
        'job_type,schedule_pattern,salary_min,salary_max,currency,'
        'salary_display,salary_period,boosted_until,boost_kind';
    final source = _backend.from('job_map_feed');
    var q = await _applyFilters(source.select(columns).eq('status', 'open'), f);
    if (f.mapBounds case final b?) {
      q = q
          .gte('map_lat', b.south)
          .lte('map_lat', b.north)
          .gte('map_lng', b.west)
          .lte('map_lng', b.east);
    }
    // PostgREST returns the count in Content-Range on the same response.
    // Advance by raw rows, even if the exact radius or duplicate pins
    // eliminate some of these jobs.
    try {
      final page = await _ordered(
        q,
        f,
        stable: true,
      ).range(offset, offset + pageSize - 1).count(CountOption.exact);
      final end = offset + page.data.length;
      return (
        jobs: page.data.map(Job.fromMap).toList(),
        nextOffset: end < page.count && end > offset ? end : null,
      );
    } on PostgrestException catch (error) {
      // The last open vacancies may have closed since the previous page.
      if (offset == 0 || error.code != 'PGRST103') rethrow;
      return (jobs: const <Job>[], nextOffset: null);
    }
  }

  // Count and list measure the same limited pool. Break ties in the chosen
  // sort for the distance pass, e.g. when many imports share a timestamp.
  PostgrestTransformBuilder<PostgrestList> _ordered(
    PostgrestFilterBuilder<PostgrestList> q,
    SearchFilters f, {
    required bool stable,
  }) {
    final orderCol = switch (f.sort) {
      SearchSort.local ||
      SearchSort.newest ||
      SearchSort.nearest => 'posted_at',
      SearchSort.salaryHigh => 'salary_max',
      SearchSort.salaryLow => 'salary_min',
    };
    final ordered = q
        .order('boost_active', ascending: false)
        .order(orderCol, ascending: f.sort == SearchSort.salaryLow);
    return stable ? ordered.order('id', ascending: true) : ordered;
  }

  /// Applies the free-text + facet filters shared by [search] and [count] to a
  /// `job_feed` query builder (the caller has already scoped it to
  /// `status = 'open'`). Generic over the builder's row type so the same logic
  /// serves both the row query (`select`) and the head count (`count`).
  /// Also excludes the caller's archived jobs (0052) — same table/scope as
  /// Home/See-all/category browse, so a dismissal actually keeps a job from
  /// resurfacing anywhere, including search and the Explore map.
  Future<PostgrestFilterBuilder<T>> _applyFilters<T>(
    PostgrestFilterBuilder<T> query,
    SearchFilters f,
  ) async {
    var q = query;
    final extra = f.extra;
    if (extra['region'] != null) q = q.eq('region', extra['region']);
    if (extra['category'] != null) q = q.eq('category_name', extra['category']);
    if (extra['verified'] == '1') q = q.eq('company_is_verified', true);
    if (extra['salaryShown'] == '1') {
      q = q.or('salary_min.not.is.null,salary_max.not.is.null');
    }
    if (f.salaryMin != null || f.salaryMax != null) {
      q = q.eq('currency', extra['currency'] ?? 'UZS');
    }
    final dismissed = await _ref.read(dismissedControllerProvider.future);
    if (dismissed.isNotEmpty) {
      q = q.not('id', 'in', '(${dismissed.join(',')})');
    }
    // PostgREST combines the words with AND, before any count or page cut.
    // Each .like() carries just one value, never a fragment of .or() syntax.
    for (final word in jobSearchWords(f.query)) {
      q = q.like('search_text', jobSearchPattern(word));
    }
    // Job-title facet (chosen in the filter sheet): a job matches if its title
    // contains any selected title. Live search skipped this — only the mock
    // applied it — so the facet did nothing against Supabase.
    if (f.titles.isNotEmpty) {
      final clauses = f.titles
          .map(ilikeSearchTerm)
          .where((t) => t.isNotEmpty)
          .map((t) => 'title.ilike.%$t%')
          .toList();
      if (clauses.isNotEmpty) q = q.or(clauses.join(','));
    }
    if (f.jobTypes.isNotEmpty) q = q.inFilter('job_type', f.jobTypes.toList());
    if (f.experienceLevels.isNotEmpty) {
      q = q.inFilter('experience_level', f.experienceLevels.toList());
    }
    if (f.workingModels.isNotEmpty) {
      q = q.inFilter('working_model', f.workingModels.toList());
    }
    if (f.schedulePatterns.isNotEmpty) {
      q = q.inFilter('schedule_pattern', f.schedulePatterns.toList());
    }
    if (f.formalizations.isNotEmpty) {
      q = q.inFilter('formalization', f.formalizations.toList());
    }
    if (f.isDaily) {
      q = q.eq('salary_period', 'day');
    } else if (f.salaryPeriods.isNotEmpty) {
      q = q.inFilter('salary_period', f.salaryPeriods.toList());
    } else {
      q = q.generalJobs();
    }
    if (f.driverLicenses.isNotEmpty) {
      // A job matches if its required licenses overlap the seeker's selection.
      q = q.overlaps('driver_licenses', f.driverLicenses.toList());
    }
    if (f.city != null && f.city!.isNotEmpty) {
      q = q.inFilter('city', cityNames(f.city!));
    }
    if (f.womenFriendly) q = q.eq('women_friendly', true);
    if (f.nightShift) q = q.eq('night_shift', true);
    if (f.disabilityFriendly) q = q.eq('disability_friendly', true);
    if (f.salaryMin != null && f.salaryMin! > 0) {
      q = q.or('salary_max.gte.${f.salaryMin},salary_min.gte.${f.salaryMin}');
    }
    if (f.salaryMax != null && f.salaryMax! < _salaryCeil) {
      q = q.or('salary_min.lte.${f.salaryMax},salary_max.lte.${f.salaryMax}');
    }
    if (f.postedWithin != null) {
      final cutoff = DateTime.now().toUtc().subtract(
        Duration(days: f.postedWithin!),
      );
      q = q.gte('posted_at', cutoff.toIso8601String());
    }
    // Radius / nearest: a lat/lng box around home (also drops pinless jobs,
    // whose distance would be a guess); the exact cut happens client-side.
    final box = commuteBox(f, _ref.read(homePointProvider));
    if (box != null) {
      q = q
          .gte('lat', box.minLat)
          .lte('lat', box.maxLat)
          .gte('lng', box.minLng)
          .lte('lng', box.maxLng);
    }
    return q;
  }

  List<Job> _filterMock(SearchFilters f) {
    final words = jobSearchWords(f.query);
    final now = DateTime.now();
    final list = mockJobs.where((j) {
      if (j.isDaily != f.isDaily) return false;
      if (words.isNotEmpty) {
        final haystack = foldJobSearch(
          "${j.title} ${j.companyName} ${j.categoryName ?? ''}",
        );
        if (!words.every(haystack.contains)) return false;
      }
      if (f.jobTypes.isNotEmpty && !f.jobTypes.contains(j.jobType)) {
        return false;
      }
      if (f.experienceLevels.isNotEmpty &&
          !f.experienceLevels.contains(j.experienceLevel)) {
        return false;
      }
      if (f.workingModels.isNotEmpty &&
          !f.workingModels.contains(j.workingModel)) {
        return false;
      }
      if (f.schedulePatterns.isNotEmpty &&
          !f.schedulePatterns.contains(j.schedulePattern)) {
        return false;
      }
      if (f.formalizations.isNotEmpty &&
          !f.formalizations.contains(j.formalization)) {
        return false;
      }
      if (f.salaryPeriods.isNotEmpty &&
          !f.salaryPeriods.contains(j.salaryPeriod)) {
        return false;
      }
      if (f.driverLicenses.isNotEmpty &&
          !f.driverLicenses.any((c) => j.driverLicenses.contains(c))) {
        return false;
      }
      if (f.salaryMin != null &&
          (j.salaryMax ?? j.salaryMin ?? 0) < f.salaryMin!) {
        return false;
      }
      if (f.salaryMax != null &&
          (j.salaryMin ?? j.salaryMax ?? 0) > f.salaryMax!) {
        return false;
      }
      if (f.postedWithin != null) {
        final cutoff = now.subtract(Duration(days: f.postedWithin!));
        if (j.postedAt == null || j.postedAt!.isBefore(cutoff)) return false;
      }
      if (f.titles.isNotEmpty &&
          !f.titles.any(
            (t) => j.title.toLowerCase().contains(t.toLowerCase()),
          )) {
        return false;
      }
      if (f.city != null &&
          f.city!.isNotEmpty &&
          !cityNames(f.city!).contains(j.city)) {
        return false;
      }
      if (f.womenFriendly && !j.womenFriendly) return false;
      if (f.nightShift && !j.nightShift) return false;
      if (f.disabilityFriendly && !j.disabilityFriendly) return false;
      return true;
    }).toList();

    switch (f.sort) {
      case SearchSort.local:
      case SearchSort.newest:
        list.sort(
          (a, b) => (b.postedAt ?? DateTime(2000)).compareTo(
            a.postedAt ?? DateTime(2000),
          ),
        );
      case SearchSort.salaryHigh:
        list.sort((a, b) => (b.salaryMax ?? 0).compareTo(a.salaryMax ?? 0));
      case SearchSort.salaryLow:
        list.sort((a, b) => (a.salaryMin ?? 0).compareTo(b.salaryMin ?? 0));
      case SearchSort.nearest:
        break; // applyCommute orders by distance below.
    }
    return applyCommute(list, f, _ref.read(homePointProvider));
  }
}

final searchRepositoryProvider = Provider<SearchRepository>(
  (ref) => SearchRepository(ref),
);
