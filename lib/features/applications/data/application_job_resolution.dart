import '../../jobs/domain/job.dart';

/// Resolves all jobs referenced by application rows. A missing related job is
/// an incomplete read, not proof that the user's application doesn't exist.
Future<Map<String, Job>> resolveApplicationJobs({
  required Iterable<String> jobIds,
  required Map<String, Job> visibleJobs,
  required Future<Map<String, Job>> Function(Set<String>) loadUnavailableJobs,
}) async {
  final ids = jobIds.toSet();
  final result = <String, Job>{...visibleJobs};
  final missing = ids.difference(result.keys.toSet());
  if (missing.isNotEmpty) result.addAll(await loadUnavailableJobs(missing));
  if (ids.any((id) => !result.containsKey(id))) {
    throw StateError('Could not resolve application vacancy');
  }
  return result;
}

/// This projection was reached only because job_feed did not expose the job.
/// Even if its raw status is `open`, it may be expired or blocked, so it must
/// never be treated as a navigable live listing.
Job unavailableAppliedJob(Map<String, dynamic> row) => Job(
  id: row['id'] as String,
  title: (row['title'] ?? '') as String,
  companyId: '',
  companyName: (row['company_name'] ?? '') as String,
  status: 'closed',
);
