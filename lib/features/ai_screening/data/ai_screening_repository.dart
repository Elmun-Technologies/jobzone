import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../domain/ai_screening.dart';

/// AI screening (0121, 0123, 0125). The candidate's steps and the employer's
/// settings are definer RPCs that check the caller; the interview itself is
/// the `screening-agent` edge function, called with the candidate's own
/// session. Nothing here returns a score to the candidate: the RPCs have none
/// to give.
///
/// Offline (no Supabase env: the unit-test substrate only) there is no
/// screening: nothing to take, nothing to rank, the service off.

/// A candidate's step the server refused.
class ScreeningCandidateException implements Exception {
  const ScreeningCandidateException(this.error);
  final ScreeningCandidateError error;
}

/// An employer's change the server refused.
class ScreeningEmployerException implements Exception {
  const ScreeningEmployerException(this.error);
  final ScreeningEmployerError error;
}

/// What one interview step answered: the agent's next question or its closing
/// words, and whether the interview is over.
typedef InterviewReply = ({String reply, bool done});

/// The employer's page in one read.
typedef JobScreeningState = ({
  String jobTitle,
  String? categorySlug,
  ScreeningQuota quota,
  List<ScreeningTrack> tracks,
  JobScreeningConfig? config,
  List<ScreeningResult> results,
});

class AiScreeningRepository {
  AiScreeningRepository(this._ref);

  final Ref _ref;

  bool get _live => Env.hasSupabase;

  SupabaseClient get _client => _ref.read(supabaseClientProvider);

  // ── The candidate ────────────────────────────────────────────────────────

  /// Where the screening of one application stands; null when it has none.
  Future<MyScreening?> mine(String applicationId) async {
    if (!_live) return null;
    final data = await _client.rpc(
      'my_screening',
      params: {'p_application': applicationId},
    );
    return MyScreening.read(data);
  }

  /// Every screening of the signed-in candidate, by application.
  Future<Map<String, ScreeningStatus>> mineAll() async {
    if (!_live || _client.auth.currentUser == null) return const {};
    return readMyScreenings(await _client.rpc('my_screenings'));
  }

  Future<void> _candidate(Future<dynamic> Function() call) async {
    try {
      await call();
    } on PostgrestException catch (e) {
      throw ScreeningCandidateException(candidateErrorOf(e.message));
    }
  }

  /// Consent: the test starts and its clock runs from this moment.
  Future<void> start(String applicationId, String lang) => _candidate(
    () => _client.rpc(
      'screening_start',
      params: {
        'p_application': applicationId,
        'p_lang': lang == 'ru' ? 'ru' : 'uz',
      },
    ),
  );

  /// The candidate says no; the application itself stays.
  Future<void> decline(String applicationId) => _candidate(
    () => _client.rpc(
      'screening_decline',
      params: {'p_application': applicationId},
    ),
  );

  /// The test's answers, graded by the database (the key is never served).
  Future<void> submitTest(String applicationId, List<int> answers) =>
      _candidate(
        () => _client.rpc(
          'screening_submit_test',
          params: {'p_application': applicationId, 'p_answers': answers},
        ),
      );

  /// One step of the interview: an empty [text] starts or resumes it,
  /// otherwise the answer is recorded and the next question comes back. An
  /// answer that reached the server is kept even when the agent could not
  /// reply (`unavailable`), so the candidate sends an empty turn to go on,
  /// not the answer again.
  Future<InterviewReply> turn(String applicationId, String text) async {
    final body = {
      'action': 'turn',
      'application_id': applicationId,
      'text': text.length > 2000 ? text.substring(0, 2000) : text,
    };
    Object? data;
    try {
      data = (await _client.functions.invoke(
        'screening-agent',
        body: body,
      )).data;
    } on FunctionException catch (e) {
      // A non-2xx answer carries its JSON body as the exception's details.
      final details = e.details;
      throw ScreeningCandidateException(
        agentErrorOf(details is Map ? '${details['error'] ?? ''}' : null),
      );
    }
    if (data is! Map || data['ok'] != true) {
      throw ScreeningCandidateException(
        agentErrorOf(data is Map ? '${data['error'] ?? ''}' : null),
      );
    }
    final reply = data['reply'];
    return (reply: reply is String ? reply : '', done: data['done'] == true);
  }

  // ── The employer ─────────────────────────────────────────────────────────

  /// The service switch, the month's interviews and the packs on sale.
  Future<ScreeningQuota> quota() async {
    if (!_live || _client.auth.currentUser == null) return ScreeningQuota.off;
    return ScreeningQuota.read(await _client.rpc('my_screening_quota'));
  }

  /// Everything the vacancy's screening page shows. The ranking is read only
  /// when the vacancy has a configuration (it is empty without one).
  Future<JobScreeningState> jobState(String jobId) async {
    if (!_live) {
      return (
        jobTitle: '',
        categorySlug: null,
        quota: ScreeningQuota.off,
        tracks: const <ScreeningTrack>[],
        config: null,
        results: const <ScreeningResult>[],
      );
    }
    final client = _client;
    final head = await Future.wait<dynamic>([
      _jobHead(jobId),
      client.rpc('my_screening_quota'),
      client.rpc('screening_tracks_public'),
      client.rpc('job_screening_config', params: {'p_job': jobId}),
    ]);
    final job = head[0] as Map<String, dynamic>?;
    final joined = job?['job_categories'];
    final category = joined is List
        ? (joined.isEmpty ? null : joined.first)
        : joined;
    final config = JobScreeningConfig.read(head[3]);
    final results = config == null
        ? const <ScreeningResult>[]
        : readResults(
            await client.rpc('job_screening_results', params: {'p_job': jobId}),
          );
    final slug = category is Map ? category['slug'] : null;
    return (
      jobTitle: '${job?['title'] ?? ''}',
      categorySlug: slug is String ? slug : null,
      quota: ScreeningQuota.read(head[1]),
      tracks: readTracks(head[2]),
      config: config,
      results: results,
    );
  }

  /// The vacancy's title and category, for the heading and the suggested
  /// track. Decoration: a failure here must not take the page down.
  Future<Map<String, dynamic>?> _jobHead(String jobId) async {
    try {
      return await _client
          .from('jobs')
          .select('title, job_categories(slug)')
          .eq('id', jobId)
          .maybeSingle();
    } catch (_) {
      return null;
    }
  }

  /// One candidate's scorecard, test answers and transcript (the owner only).
  Future<ScreeningDetail?> detail(String applicationId) async {
    if (!_live) return null;
    return ScreeningDetail.read(
      await _client.rpc(
        'screening_detail',
        params: {'p_application': applicationId},
      ),
    );
  }

  Future<void> _employer(Future<dynamic> Function() call) async {
    try {
      await call();
    } on PostgrestException catch (e) {
      throw ScreeningEmployerException(employerErrorOf(e.message));
    }
  }

  /// Turns the screening on or off for a vacancy and picks its track.
  Future<void> setJobScreening(
    String jobId, {
    required String track,
    required bool enabled,
    required int shortlistSize,
  }) => _employer(
    () => _client.rpc(
      'set_job_screening',
      params: {
        'p_job': jobId,
        'p_track': track,
        'p_enabled': enabled,
        'p_shortlist_size': shortlistSize,
      },
    ),
  );

  /// Buys a pack of interviews from the Hamyon (the price is the server's).
  Future<void> buyPack(int size) => _employer(
    () => _client.rpc('buy_screening_pack', params: {'p_size': size}),
  );
}

final aiScreeningRepositoryProvider = Provider<AiScreeningRepository>(
  AiScreeningRepository.new,
);

/// The clock the test's countdown reads. A provider so a widget test can move
/// time; the app always reads the device's.
final screeningNowProvider = Provider<DateTime Function()>(
  (ref) => DateTime.now,
);

/// One application's screening as the candidate sees it.
final myScreeningProvider = FutureProvider.autoDispose
    .family<MyScreening?, String>(
      (ref, id) => ref.read(aiScreeningRepositoryProvider).mine(id),
    );

/// The candidate's screenings by application: the applications list reads it
/// to ask them to go on. A failure reads as "none" so the list never breaks.
final myScreeningsProvider =
    FutureProvider.autoDispose<Map<String, ScreeningStatus>>((ref) async {
      try {
        return await ref.read(aiScreeningRepositoryProvider).mineAll();
      } catch (_) {
        return const {};
      }
    });

/// Whether the service is on, for the entry row on the applicants page.
final screeningQuotaProvider = FutureProvider.autoDispose<ScreeningQuota>((
  ref,
) async {
  try {
    return await ref.read(aiScreeningRepositoryProvider).quota();
  } catch (_) {
    return ScreeningQuota.off;
  }
});

final jobScreeningProvider = FutureProvider.autoDispose
    .family<JobScreeningState, String>(
      (ref, jobId) => ref.read(aiScreeningRepositoryProvider).jobState(jobId),
    );

final screeningDetailProvider = FutureProvider.autoDispose
    .family<ScreeningDetail?, String>(
      (ref, id) => ref.read(aiScreeningRepositoryProvider).detail(id),
    );
