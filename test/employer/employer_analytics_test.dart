import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/employer/domain/employer_analytics.dart';

// Twin of webapp tests/employer-analytics.test.ts.
void main() {
  test('reads the payload defensively', () {
    final a = EmployerAnalytics.fromJson({
      'days': 7,
      'jobs': [
        {
          'job_id': 'j1',
          'title': 'Omborchi',
          'status': 'open',
          'views': 200,
          'applications': 5,
          'interviews': 2,
          'hired': 1,
        },
        {'job_id': 'j2', 'title': 'Qorovul', 'views': '50'},
      ],
      'daily': [
        {'day': '2026-12-01', 'views': 10, 'applications': 1},
      ],
    });
    expect(a.days, 7);
    expect(a.jobs[1].views, 50);
    expect(a.jobs[1].applications, 0);
    expect(a.daily.single.applications, 1);
    final empty = EmployerAnalytics.fromJson(null);
    expect(empty.days, 30);
    expect(empty.jobs, isEmpty);
  });

  test('sums the window and gives applications per 100 views', () {
    final a = EmployerAnalytics.fromJson({
      'jobs': [
        {'views': 200, 'applications': 5, 'interviews': 2, 'hired': 1},
        {'views': 50, 'applications': 0},
      ],
    });
    expect(a.views, 250);
    expect(a.applications, 5);
    expect(a.interviews, 2);
    expect(a.hired, 1);
    expect(a.conversion, 2.0);
    expect(EmployerAnalytics.fromJson({}).conversion, isNull);
  });

  test('reads the highlight refusals', () {
    expect(
      highlightRefusalOf('brand_listing_limit', '1'),
      isA<HighlightLimit>().having((r) => r.limit, 'limit', 1),
    );
    expect(
      highlightRefusalOf('entitlement_required', 'brand_listings'),
      isA<HighlightLocked>(),
    );
    expect(highlightRefusalOf('job_not_open', null), isNull);
  });
}
