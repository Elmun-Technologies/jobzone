import 'dart:math' as math;

import '../../commute/domain/home_point.dart';
import '../../jobs/domain/job.dart';
import 'search_filters.dart';

/// A lat/lng rectangle — what PostgREST can filter `job_feed` by (plain
/// gte/lte on the lat/lng columns) before the exact distance is known.
class GeoBox {
  const GeoBox(this.minLat, this.maxLat, this.minLng, this.maxLng);
  final double minLat;
  final double maxLat;
  final double minLng;
  final double maxLng;

  /// The smallest box containing every point within [km] of [c].
  factory GeoBox.around(HomePoint c, double km) {
    const kmPerDegLat = 111.32;
    final dLat = km / kmPerDegLat;
    final cosLat = math.cos(c.lat * math.pi / 180).abs();
    final dLng = km / (kmPerDegLat * math.max(cosLat, 0.01));
    return GeoBox(c.lat - dLat, c.lat + dLat, c.lng - dLng, c.lng + dLng);
  }
}

/// When "nearest" is asked for without a radius, the server read is still
/// bounded — the whole of a region's commute belt — so "nearest" ranks the
/// right pool instead of the 60 newest vacancies in the country.
const double kNearestPoolKm = 50;

/// The box the server read is narrowed to, or null when distance plays no
/// part (no home point, or neither a radius nor the nearest sort).
GeoBox? commuteBox(SearchFilters f, HomePoint? home) {
  if (home == null) return null;
  if (f.radiusKm != null) return GeoBox.around(home, f.radiusKm!.toDouble());
  if (f.sort == SearchSort.nearest) return GeoBox.around(home, kNearestPoolKm);
  return null;
}

/// The exact pass after the box read: drops the box's corners beyond the
/// radius and, for `nearest`, orders by distance (jobs with no exact address
/// last, in their incoming order). A no-op without a home point.
List<Job> applyCommute(List<Job> jobs, SearchFilters f, HomePoint? home) {
  if (home == null) return jobs;
  var out = jobs;
  if (f.radiusKm != null) {
    final r = f.radiusKm!.toDouble();
    out = [
      for (final j in out)
        if ((home.kmTo(j.lat, j.lng) ?? double.infinity) <= r) j,
    ];
  }
  if (f.sort == SearchSort.nearest) {
    final indexed = [for (var i = 0; i < out.length; i++) (i, out[i])];
    indexed.sort((a, b) {
      final da = home.kmTo(a.$2.lat, a.$2.lng);
      final db = home.kmTo(b.$2.lat, b.$2.lng);
      if (da == null && db == null) return a.$1.compareTo(b.$1);
      if (da == null) return 1;
      if (db == null) return -1;
      final c = da.compareTo(db);
      return c != 0 ? c : a.$1.compareTo(b.$1);
    });
    out = [for (final e in indexed) e.$2];
  }
  return out;
}
