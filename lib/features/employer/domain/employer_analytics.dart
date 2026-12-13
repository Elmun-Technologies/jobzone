/// Vacancy analytics (migration 0118 `employer_analytics`). Twin of webapp
/// `lib/employer-analytics.ts`, with the same reader and totals.
class JobAnalytics {
  const JobAnalytics({
    required this.jobId,
    required this.title,
    this.status = 'open',
    this.views = 0,
    this.applications = 0,
    this.interviews = 0,
    this.hired = 0,
  });

  final String jobId;
  final String title;
  final String status;
  final int views;
  final int applications;
  final int interviews;
  final int hired;
}

class DailyAnalytics {
  const DailyAnalytics({
    required this.day,
    this.views = 0,
    this.applications = 0,
  });
  final String day;
  final int views;
  final int applications;
}

class EmployerAnalytics {
  const EmployerAnalytics({
    this.days = 30,
    this.jobs = const [],
    this.daily = const [],
  });

  factory EmployerAnalytics.fromJson(Object? raw) {
    final o = raw is Map ? raw : const {};
    int n(Object? v) =>
        v is num ? v.toInt() : int.tryParse(v?.toString() ?? '') ?? 0;
    List<Map> list(Object? v) => v is List ? v.whereType<Map>().toList() : [];
    final days = n(o['days']);
    return EmployerAnalytics(
      days: days == 0 ? 30 : days,
      jobs: [
        for (final j in list(o['jobs']))
          JobAnalytics(
            jobId: '${j['job_id'] ?? ''}',
            title: '${j['title'] ?? ''}',
            status: '${j['status'] ?? 'open'}',
            views: n(j['views']),
            applications: n(j['applications']),
            interviews: n(j['interviews']),
            hired: n(j['hired']),
          ),
      ],
      daily: [
        for (final d in list(o['daily']))
          DailyAnalytics(
            day: '${d['day'] ?? ''}',
            views: n(d['views']),
            applications: n(d['applications']),
          ),
      ],
    );
  }

  final int days;
  final List<JobAnalytics> jobs;
  final List<DailyAnalytics> daily;

  int _sum(int Function(JobAnalytics) f) => jobs.fold(0, (a, j) => a + f(j));
  int get views => _sum((j) => j.views);
  int get applications => _sum((j) => j.applications);
  int get interviews => _sum((j) => j.interviews);
  int get hired => _sum((j) => j.hired);

  /// Applications per 100 views, one decimal; null without views.
  double? get conversion =>
      views > 0 ? (applications / views * 1000).round() / 10 : null;
}

/// The outcome of lighting up a vacancy with the plan's look.
sealed class HighlightResult {
  const HighlightResult();
}

class HighlightDone extends HighlightResult {
  const HighlightDone(this.kind);
  final String kind;
}

class HighlightLimit extends HighlightResult {
  const HighlightLimit(this.limit);
  final int limit;
}

class HighlightLocked extends HighlightResult {
  const HighlightLocked();
}

/// Reads the database's refusal of `plan_highlight_job`.
HighlightResult? highlightRefusalOf(String? message, String? hint) {
  final m = message ?? '';
  if (m.contains('brand_listing_limit')) {
    return HighlightLimit(int.tryParse(hint ?? '') ?? 0);
  }
  if (m.contains('entitlement_required')) return const HighlightLocked();
  return null;
}
