import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/supabase/supabase_providers.dart';
import '../../commute/application/home_point_controller.dart';
import '../../geo/application/local_area_controller.dart';
import '../../jobs/application/dismissed_controller.dart';
import '../../jobs/domain/job.dart';
import '../data/search_repository.dart';
import '../domain/commute_filter.dart';
import '../domain/search_filters.dart';

/// One search for the list and search field. Riverpod owns the request
/// from the first load onwards, so superseded futures cannot publish stale
/// results or errors, even if the initial unfiltered load finishes last.
class SearchController extends AsyncNotifier<List<Job>> {
  String? _owner;
  SearchFilters _filters = const SearchFilters();
  SearchFilters get filters => _filters;

  @override
  Future<List<Job>> build() {
    final id = ref.watch(currentUserIdProvider);
    if (id != _owner) {
      _owner = id;
      _filters = const SearchFilters();
    }
    if (_filters.radiusKm != null || _filters.sort == SearchSort.nearest) {
      ref.watch(homePointProvider);
    }
    final area = _filters.useLocalOrder ? ref.watch(localAreaProvider) : null;
    return ref.watch(searchRepositoryProvider).search(_filters, area: area);
  }

  Future<void> setQuery(String query) async {
    final q = query.trim();
    if (q == _filters.query && !state.hasError) return;
    await applyFilters(_filters.copyWith(query: q));
  }

  Future<void> applyFilters(SearchFilters filters) {
    _filters = filters;
    return retry();
  }

  Future<void> reset() => applyFilters(const SearchFilters());

  /// Widen the results without losing what the seeker typed or how they
  /// ordered the list.
  Future<void> clearFacets() => applyFilters(
    SearchFilters(
      query: _filters.query,
      sort: _filters.sort,
    ).withDailyPay(_filters.isDaily),
  );

  Future<void> retry() async {
    ref.invalidateSelf(asReload: true);
    try {
      await future;
    } catch (_) {
      // The provider exposes the error to the list and map. UI callbacks
      // (including pull-to-refresh) do not need to throw a second time.
    }
  }
}

final searchControllerProvider =
    AsyncNotifierProvider<SearchController, List<Job>>(
      SearchController.new,
      retry: (_, _) => null,
    );

class MapJobs {
  const MapJobs(
    this.jobs,
    this.nextOffset, {
    this.loadingMore = false,
    this.failed = false,
  });

  final List<Job> jobs;
  final int? nextOffset;
  final bool loadingMore;
  final bool failed;
}

/// One cursor per visible set of filters. Never replace already visible pins
/// with a full-screen spinner or error when requesting another page.
class MapJobsController extends AsyncNotifier<MapJobs> {
  MapJobsController(this.filters);
  final SearchFilters filters;

  @override
  Future<MapJobs> build() async {
    final scope = ref;
    scope.watch(currentUserIdProvider);
    scope.watch(dismissedControllerProvider.future);
    if (filters.radiusKm != null || filters.sort == SearchSort.nearest) {
      scope.watch(homePointProvider);
    }
    scope.watch(searchRepositoryProvider);
    final first = await _page(scope, const MapJobs([], 0));
    // Preserve the two-page initial view. Further pages always require a tap.
    if (!scope.mounted || first.nextOffset == null) return first;
    return _page(scope, first);
  }

  Future<MapJobs> _page(Ref scope, MapJobs before) async {
    final offset = before.nextOffset!;
    try {
      final page = await scope
          .read(searchRepositoryProvider)
          .mapPage(filters, offset);
      if (!scope.mounted) return before;
      final unique = {for (final job in before.jobs) job.id: job};
      for (final job in page.jobs) {
        unique.putIfAbsent(job.id, () => job);
      }
      final jobs = applyCommute(
        unique.values.toList(),
        filters,
        scope.read(homePointProvider),
      );
      return MapJobs(jobs, page.nextOffset);
    } catch (_) {
      if (offset == 0) rethrow;
      return MapJobs(before.jobs, offset, failed: true);
    }
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || current.nextOffset == null || current.loadingMore) {
      return;
    }
    final scope = ref;
    state = AsyncData(
      MapJobs(current.jobs, current.nextOffset, loadingMore: true),
    );
    final next = await _page(scope, current);
    if (scope.mounted) state = AsyncData(next);
  }
}

final mapJobsProvider = AsyncNotifierProvider.autoDispose
    .family<MapJobsController, MapJobs, SearchFilters>(
      MapJobsController.new,
      retry: (_, _) => null,
    );
