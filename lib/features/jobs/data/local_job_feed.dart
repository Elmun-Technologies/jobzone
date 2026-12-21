import 'package:supabase_flutter/supabase_flutter.dart';

import '../../geo/domain/local_area.dart';
import '../domain/job.dart';
import '../domain/job_locality.dart';

/// Filter before counting or paginating. IS DISTINCT FROM keeps legacy rows
/// without a quoted pay period as well as hourly, shift and monthly rates.
extension DiscoveryPayPeriod<T> on PostgrestFilterBuilder<T> {
  PostgrestFilterBuilder<T> generalJobs() => isDistinct('salary_period', 'day');
}

/// The RPC ranks across the entire market. Keep filtering and pagination on
/// the server, but never append an outer order to its pre-ranked rows.
PostgrestFilterBuilder<PostgrestList> localJobFeed(
  SupabaseClient client,
  LocalArea area, {
  bool recommendations = false,
}) => client.rpc<PostgrestList>(
  recommendations ? 'local_recommended_jobs' : 'local_job_feed',
  // Serialize through the area model, which rounds coordinates before use.
  params: {for (final e in area.toJson().entries) 'p_${e.key}': e.value},
);

/// During rollout, only a missing RPC can fall back to the original source.
/// Keep the same explicit filters, exclusions and page bounds in both paths.
Future<List<Job>> discoveryPage(
  LocalArea? area,
  Future<PostgrestList> Function(LocalArea? scope) fetch,
) async {
  Future<List<Job>> read(LocalArea? scope) async =>
      (await fetch(scope)).map(Job.fromMap).toList();

  if (area == null) return read(null);
  try {
    return await read(area);
  } on PostgrestException catch (error) {
    if (error.code != 'PGRST202' && error.code != '42883') rethrow;
    return localFirst(await read(null), area).toList();
  }
}
