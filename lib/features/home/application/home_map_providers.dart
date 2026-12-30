import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../../commute/application/home_point_controller.dart';
import '../../commute/domain/home_point.dart';
import '../../geo/application/local_area_controller.dart';
import '../../jobs/domain/job.dart';
import '../../jobs/presentation/util/job_map.dart';
import '../../search/data/search_repository.dart';
import '../../search/domain/commute_filter.dart';
import '../../search/domain/search_filters.dart';

const _tashkent = LatLng(41.3111, 69.2797);

/// Where the Home map opens: the seeker's home, else their area, else the
/// city with the most vacancies.
final homeMapCenterProvider = Provider<LatLng>((ref) {
  final home = ref.watch(homePointProvider);
  if (home != null) return LatLng(home.lat, home.lng);
  return areaMapCenter(ref.watch(localAreaProvider)) ?? _tashkent;
});

/// The vacancies around [homeMapCenterProvider], pins only. Reads a coarse
/// square, so the home point itself never leaves the phone.
final homeMapJobsProvider = FutureProvider<List<Job>>((ref) async {
  final center = ref.watch(homeMapCenterProvider);
  final box = GeoBox.around(
    HomePoint(center.latitude, center.longitude).coarse,
    15,
  );
  final page = await ref
      .watch(searchRepositoryProvider)
      .mapPage(
        SearchFilters(
          mapBounds: (
            south: box.minLat,
            west: box.minLng,
            north: box.maxLat,
            east: box.maxLng,
          ),
        ),
        0,
        pageSize: 300,
      );
  return page.jobs;
});
