import 'package:intl/intl.dart';

/// Convert only at the display boundary. Persist actual instants in UTC.
DateTime tashkent(DateTime instant) =>
    instant.toUtc().add(const Duration(hours: 5));
String localStamp(DateTime instant) =>
    DateFormat('dd.MM.yyyy · HH:mm', 'en').format(tashkent(instant));
DateTime shiftDay(DateTime now, int offset) {
  final d = tashkent(now);
  return DateTime.utc(d.year, d.month, d.day + offset, -5);
}

class ListingTerms {
  const ListingTerms({
    this.guaranteed = false,
    this.start,
    this.end,
    this.payAt,
    this.places,
  });
  final bool guaranteed;
  final DateTime? start, end, payAt;
  final int? places;
  factory ListingTerms.read(Map<String, dynamic> row) {
    DateTime? instant(String key) =>
        DateTime.tryParse(row[key]?.toString() ?? '')?.toUtc();
    return ListingTerms(
      guaranteed: row['fixed_pay'] != null,
      start: instant('shift_start'),
      end: instant('shift_end'),
      payAt: instant('shift_pay_at'),
      places: row['shift_places'] as int?,
    );
  }
  bool valid({
    required num? min,
    required num? max,
    required String address,
    required bool shift,
    required DateTime now,
  }) {
    if (guaranteed && (min == null || min <= 0 || (max != null && max < min))) {
      return false;
    }
    if (!shift) return true;
    final a = start, b = end, c = payAt, n = places;
    return guaranteed &&
        address.trim().isNotEmpty &&
        a != null &&
        b != null &&
        c != null &&
        n != null &&
        n > 0 &&
        n <= 500 &&
        a.isAfter(now) &&
        b.isAfter(a) &&
        !b.isAfter(a.add(const Duration(days: 1))) &&
        !c.isBefore(b) &&
        !c.isAfter(b.add(const Duration(days: 7)));
  }

  Map<String, dynamic> write(num? min, num? max) => {
    'fixed_pay': guaranteed ? min : null,
    'bonus_cap': guaranteed && min != null ? (max ?? min) - min : null,
    if (guaranteed) 'salary_max': max ?? min,
    'shift_start': start?.toUtc().toIso8601String(),
    'shift_end': end?.toUtc().toIso8601String(),
    'shift_places': places,
    'shift_pay_at': payAt?.toUtc().toIso8601String(),
  };
}
