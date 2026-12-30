import 'dart:math' as math;

import '../../search/domain/commute_filter.dart';

/// One part of what a visit may show, cut at a random place in the open feed.
class FeedSlice {
  const FeedSlice({
    required this.limit,
    this.days,
    this.category,
    this.region,
    this.box,
  });

  final int limit;

  /// Only vacancies posted within this many days.
  final int? days;
  final String? category;
  final String? region;
  final GeoBox? box;
}

/// Vacancy ids are random, so a run of them from a random id is a fair sample
/// without any help from the database. Read towards the longer side ([up]),
/// so a cut near either end still finds enough rows.
({String from, bool up}) randomCut([math.Random? random]) {
  final cut = (random ?? math.Random()).nextInt(0x100000000);
  final head = cut.toRadixString(16).padLeft(8, '0');
  return (from: '$head-0000-4000-8000-000000000000', up: cut < 0x80000000);
}
