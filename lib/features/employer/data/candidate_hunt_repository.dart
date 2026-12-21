import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../domain/candidate_hunt.dart';

/// Every read is scoped to the current employer. Never fall back to a public
/// search or a local success response if the backend is unavailable.
class CandidateHuntRepository {
  const CandidateHuntRepository(this._client);

  final SupabaseClient? _client;

  Future<HuntVacancy?> vacancy(String jobId) async {
    if (_client == null) return null;
    final row = await _client
        .from('my_jobs')
        .select('title,status,blocked_at,expires_at,region,district,city')
        .eq('id', jobId)
        .maybeSingle();
    return HuntVacancy.fromOwnedJob(row);
  }

  Future<List<HuntCandidate>> candidates(HuntQuery query) async {
    final client = _client;
    if (client == null) throw StateError('Not signed in');
    final rows = await client.rpc<List<dynamic>>(
      'local_candidates',
      params: {
        'p_job_id': query.jobId,
        'p_region': query.region,
        'p_district': query.district,
      },
    );
    // Preserve the RPC's ranking and limit.
    return [
      for (final row in rows)
        HuntCandidate.fromMap(row as Map<String, dynamic>),
    ];
  }

  Future<HuntInviteResult> invite(String jobId, String candidateId) async {
    final client = _client;
    if (client == null) return const HuntUnavailable(vacancy: true);
    try {
      // Ownership, availability, deduplication, quota and the notification
      // are handled atomically by the existing invite_candidate RPC (0117).
      await client.rpc(
        'invite_candidate',
        params: {'p_job_id': jobId, 'p_candidate': candidateId},
      );
      return const HuntInvited();
    } on PostgrestException catch (error) {
      switch (error.message) {
        case 'candidate_invite_limit':
          final count = int.tryParse(error.hint ?? '');
          if (count == null || count < 0) rethrow;
          return HuntLimit(count);
        case 'not authorized':
        case 'job_not_open':
          return const HuntUnavailable(vacancy: true);
        case 'candidate_not_available':
        case 'cannot_invite_self':
          return const HuntUnavailable(vacancy: false);
        default:
          rethrow;
      }
    }
  }
}

final candidateHuntRepositoryProvider = Provider<CandidateHuntRepository>((
  ref,
) {
  final userId = ref.watch(currentUserIdProvider);
  return CandidateHuntRepository(
    Env.hasSupabase && userId != null
        ? ref.watch(supabaseClientProvider)
        : null,
  );
});

final huntVacancyProvider = FutureProvider.autoDispose
    .family<HuntVacancy?, String>(
      (ref, id) => ref.watch(candidateHuntRepositoryProvider).vacancy(id),
      retry: (_, _) => null,
    );

final huntCandidatesProvider = FutureProvider.autoDispose
    .family<List<HuntCandidate>, HuntQuery>(
      (ref, query) =>
          ref.watch(candidateHuntRepositoryProvider).candidates(query),
      retry: (_, _) => null,
    );
