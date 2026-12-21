import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/supabase/supabase_providers.dart';
import '../../commute/application/home_point_controller.dart';
import '../../geo/application/local_area_controller.dart';
import '../../jobs/domain/job.dart';
import '../data/search_repository.dart';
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
  Future<void> clearFacets() =>
      applyFilters(SearchFilters(query: _filters.query, sort: _filters.sort));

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

/// Only subscribe while the map is visible. Reuse explicit facets and
/// keywords, independently of the area-first ranking used by the list.
final mapJobsProvider = FutureProvider.autoDispose
    .family<List<Job>, SearchFilters>((ref, filters) {
      ref.watch(currentUserIdProvider);
      if (filters.radiusKm != null || filters.sort == SearchSort.nearest) {
        ref.watch(homePointProvider);
      }
      return ref.watch(searchRepositoryProvider).search(filters, forMap: true);
    }, retry: (_, _) => null);
