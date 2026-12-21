import 'dart:collection';

import '../../geo/domain/local_area.dart';
import 'job.dart';

/// Keep the original order within each band. This preserves résumé scores
/// in the compatibility path and lets the carousel rotate each band separately.
Iterable<List<Job>> localityGroups(Iterable<Job> jobs, LocalArea? area) {
  if (area == null) return [jobs.toList()];
  final groups = SplayTreeMap<int, List<Job>>();
  for (final job in jobs) {
    (groups[localityTier(job, area)] ??= []).add(job);
  }
  return groups.values;
}

Iterable<Job> localFirst(Iterable<Job> jobs, LocalArea? area) =>
    area == null ? jobs : localityGroups(jobs, area).expand((group) => group);
