import '../../commute/domain/home_point.dart';
import '../../geo/domain/local_area.dart';
import '../../jobs/domain/feed_slice.dart';
import '../../search/domain/commute_filter.dart';
import 'for_you.dart';

/// What a visit may show beyond the newest vacancies. The newest few dozen
/// are often one region's evening batch, so ranking only those gave everyone
/// the same jobs. The web twin is `webapp/src/lib/discovery-pool.ts`.
abstract final class FeedSlices {
  static const int wide = 40;
  static const int week = 40;
  static const int weekDays = 7;
  static const int trade = 15;
  static const int trades = 2;
  static const int near = 25;
  static const double nearKm = 5;
}

/// The trades this person opens, saves and applies to most, best first.
List<String> leadingTrades(Map<String, InterestEntry> interests, int nowMs) {
  final liked = [
    for (final e in interests.entries) (name: e.key, weight: e.value.at(nowMs)),
  ].where((e) => e.weight > 0.5).toList();
  liked.sort((a, b) => b.weight.compareTo(a.weight));
  return [for (final e in liked.take(FeedSlices.trades)) e.name];
}

List<FeedSlice> feedSlices({
  required LocalArea? area,
  required HomePoint? home,
  required Map<String, InterestEntry> interests,
  required int nowMs,
}) {
  final region = area?.region;
  // Neither the home pin nor a device fix leaves the phone exactly.
  final near =
      home ??
      (area?.lat != null && area?.lng != null
          ? HomePoint(area!.lat!, area.lng!)
          : null);
  return [
    FeedSlice(
      limit: FeedSlices.week,
      days: FeedSlices.weekDays,
      region: region,
    ),
    FeedSlice(limit: FeedSlices.wide, region: region),
    for (final category in leadingTrades(interests, nowMs))
      FeedSlice(limit: FeedSlices.trade, category: category, region: region),
    if (near != null)
      FeedSlice(
        limit: FeedSlices.near,
        box: GeoBox.around(near.coarse, FeedSlices.nearKm),
      ),
  ];
}
