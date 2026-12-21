import '../../../core/utils/geo.dart';

/// Where the seeker lives — the anchor every "how far is this job" answer is
/// measured from. The exact point stays on the device; only [coarse] (snapped
/// to a ~500 m grid) is written to `profiles.lat/lng`, which RLS shows to the
/// seeker. With explicit opt-in, active applications can share an even
/// coarser area with their employer through `applicant_locations` (0133).
class HomePoint {
  const HomePoint(this.lat, this.lng);

  final double lat;
  final double lng;

  /// Grid step for the stored copy: 0.005° ≈ 550 m north–south and ≈ 420 m
  /// east–west at Uzbekistan's latitude — enough for a commute estimate, too
  /// coarse to name a building.
  static const double coarseStep = 0.005;

  HomePoint get coarse => HomePoint(_snap(lat), _snap(lng));

  static double _snap(double v) {
    final snapped = (v / coarseStep).round() * coarseStep;
    // Trim float noise (0.005 * n is rarely exact) so the stored value is
    // readable: 41.31 instead of 41.309999999999995.
    return double.parse(snapped.toStringAsFixed(3));
  }

  /// Straight-line kilometres to a point, or null when the point is unknown.
  double? kmTo(double? toLat, double? toLng) =>
      geoDistanceKm(lat, lng, toLat, toLng);

  /// `"lat,lng"` — the shared-preferences form.
  String encode() => '$lat,$lng';

  static HomePoint? tryParse(String? raw) {
    if (raw == null) return null;
    final parts = raw.split(',');
    if (parts.length != 2) return null;
    final lat = double.tryParse(parts[0]);
    final lng = double.tryParse(parts[1]);
    if (lat == null || lng == null) return null;
    if (lat.abs() > 90 || lng.abs() > 180) return null;
    return HomePoint(lat, lng);
  }

  @override
  bool operator ==(Object other) =>
      other is HomePoint && other.lat == lat && other.lng == lng;

  @override
  int get hashCode => Object.hash(lat, lng);
}

/// How a commute feels, by straight-line distance. Bands are deliberately
/// round numbers a person can reason about; they are not travel times.
enum CommuteBand {
  /// ≤ 3 km — walkable or one short ride.
  near,

  /// ≤ 8 km — a normal city commute.
  medium,

  /// > 8 km — the distance at which people start arriving late.
  far;

  static const double nearMaxKm = 3;
  static const double mediumMaxKm = 8;

  static CommuteBand of(double km) => km <= nearMaxKm
      ? CommuteBand.near
      : km <= mediumMaxKm
      ? CommuteBand.medium
      : CommuteBand.far;
}

/// The radius choices offered in search and on the map, in km.
const List<int> kCommuteRadiiKm = [2, 5, 10, 20];
