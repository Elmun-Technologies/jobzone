import '../../../core/utils/money.dart';
import 'job.dart';

/// What such work usually pays a month, for a vacancy that does not say
/// (0160). An estimate from other employers' vacancies, never the employer's
/// word: always shown next to "negotiable", not instead of it. Twin of the
/// web's `lib/pay-estimate.ts`.
class PayEstimate {
  const PayEstimate({
    required this.low,
    required this.high,
    required this.employers,
    required this.local,
  });

  final num low;
  final num high;

  /// How many employers it is based on.
  final int employers;

  /// From the vacancy's own region, not the whole country.
  final bool local;

  static PayEstimate? fromRow(Map<String, dynamic> row) {
    final low = row['low'];
    final high = row['high'];
    final employers = row['employers'];
    if (low is! num || high is! num || employers is! num) return null;
    if (low <= 0 || high < low || employers <= 0) return null;
    return PayEstimate(
      low: low,
      high: high,
      employers: employers.toInt(),
      local: row['local'] == true,
    );
  }

  /// "4 – 6 mln soʻm", one figure when both ends are the same.
  String get text {
    final from = compactMillions(low);
    final to = compactMillions(high);
    return '${from == to ? from : '$from – $to'} ${mlnLabel()} ${uzsLabel()}';
  }
}

/// Worth asking the market about: an open vacancy with no pay, by the month.
bool wantsPayEstimate(Job job) =>
    job.salaryMin == null &&
    job.salaryMax == null &&
    !job.isClosed &&
    (job.salaryPeriod == null || job.salaryPeriod == 'month');
