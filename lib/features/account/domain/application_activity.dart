import '../../../shared/enums/enums.dart';

/// One current state per application. Status changes are not extra applications.
typedef ApplicationActivity = ({DateTime appliedAt, ApplicationStatus status});

/// Count by submission date in local calendar days, including today. A null
/// period means the full history. Each status reflects the outcome now, not
/// the status the application had at the end of a previous period.
Map<ApplicationStatus, int> applicationCounts(
  Iterable<ApplicationActivity> activity, {
  required DateTime now,
  int? days,
}) {
  assert(days == null || days > 0);
  final today = now.toLocal();
  final start = days == null
      ? null
      : DateTime(today.year, today.month, today.day - days + 1);
  final tomorrow = DateTime(today.year, today.month, today.day + 1);
  final counts = <ApplicationStatus, int>{};
  for (final a in activity) {
    if (start != null &&
        (a.appliedAt.isBefore(start) || !a.appliedAt.isBefore(tomorrow))) {
      continue;
    }
    counts[a.status] = (counts[a.status] ?? 0) + 1;
  }
  return counts;
}
