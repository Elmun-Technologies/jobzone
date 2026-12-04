import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/applications/data/application_job_resolution.dart';
import 'package:jobzone/features/jobs/domain/job.dart';

void main() {
  const visible = Job(
    id: 'live', title: 'Live', companyId: 'company', companyName: 'Company',
  );
  final unavailable = unavailableAppliedJob({
    'id': 'old', 'title': 'Old', 'company_name': 'Company', 'status': 'open',
  });

  test('resolves live and unavailable application jobs without dropping rows', () async {
    var requested = <String>{};
    final jobs = await resolveApplicationJobs(
      jobIds: ['live', 'old', 'old'],
      visibleJobs: {'live': visible},
      loadUnavailableJobs: (ids) async {
        requested = ids;
        return {'old': unavailable};
      },
    );
    expect(requested, {'old'});
    expect(jobs.keys.toSet(), {'live', 'old'});
    expect(jobs['old']!.title, 'Old');
    // Even if the database status is open, a feed-excluded job may be
    // expired or blocked and should not link to a live vacancy page.
    expect(jobs['old']!.status, 'closed');
  });

  test('propagates an unavailable-job lookup error', () async {
    await expectLater(
      resolveApplicationJobs(
        jobIds: ['old'],
        visibleJobs: {},
        loadUnavailableJobs: (_) async => throw StateError('network'),
      ),
      throwsStateError,
    );
  });

  test('an unresolved job is an error, not a silently omitted application', () async {
    await expectLater(
      resolveApplicationJobs(
        jobIds: ['old'],
        visibleJobs: {},
        loadUnavailableJobs: (_) async => {},
      ),
      throwsStateError,
    );
  });

  test('does not request fallback data for an empty or fully resolved list', () async {
    var calls = 0;
    Future<Map<String, Job>> load(Set<String> ids) async {
      calls++;
      return {};
    }
    await resolveApplicationJobs(jobIds: [], visibleJobs: {}, loadUnavailableJobs: load);
    await resolveApplicationJobs(
      jobIds: ['live'], visibleJobs: {'live': visible}, loadUnavailableJobs: load,
    );
    expect(calls, 0);
  });
}
