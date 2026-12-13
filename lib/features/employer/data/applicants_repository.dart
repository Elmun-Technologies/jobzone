import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../applications/domain/application.dart';
import '../../../shared/enums/enums.dart';
import '../../profile/domain/cv_models.dart';
import '../domain/applicant.dart';
import '../domain/applicant_filters.dart';
import '../domain/requirement_match.dart';
import 'mock_applicants.dart';

// Offline store so status changes persist across navigation without a backend.
final List<Applicant> _offlineStore = [];
bool _seeded = false;

/// Employer-side view of applications: list applicants for a job (or across all
/// of the employer's jobs) and move them through the hiring pipeline. Owner
/// access is granted by the `is_job_owner` RLS helper.
///
/// Status changes **insert a row into `application_status_history`**; the
/// `sync_application_status` trigger denormalizes `applications.current_status`.
/// We never write `current_status` directly — that would bypass the timeline.
class ApplicantsRepository {
  ApplicantsRepository(this._ref);

  final Ref _ref;

  bool get _live => Env.hasSupabase;

  Future<List<Applicant>> allApplicants() async {
    if (!_live) {
      _seedOffline();
      return [..._offlineStore];
    }
    final client = _ref.read(supabaseClientProvider);
    final uid = client.auth.currentUser?.id;
    if (uid == null) return const [];
    final rows = await client
        .from('applications')
        .select(
          'id, applicant_id, current_status, applied_at, priority, cover_letter, '
          'answers, job_id, '
          'jobs!inner(title, screening_questions, lat, lng, company_id, '
          'companies!inner(owner_id)), '
          'profiles_public(full_name, headline, avatar_url)',
        )
        .eq('jobs.companies.owner_id', uid)
        .order('applied_at', ascending: false);
    final coords = await _coords();
    return (rows as List)
        .map((r) => _fromRow(r as Map<String, dynamic>, coords))
        .toList();
  }

  Future<List<Applicant>> applicantsForJob(String jobId) async {
    if (!_live) {
      _seedOffline();
      return [
        for (final a in _offlineStore)
          if (a.jobId == jobId) a,
      ];
    }
    final client = _ref.read(supabaseClientProvider);
    final rows = await client
        .from('applications')
        .select(
          'id, applicant_id, current_status, applied_at, priority, cover_letter, '
          'answers, job_id, jobs(title, screening_questions, lat, lng), '
          'profiles_public(full_name, headline, avatar_url)',
        )
        .eq('job_id', jobId)
        .order('priority', ascending: false)
        .order('applied_at', ascending: false);
    final coords = await _coords();
    return (rows as List)
        .map((r) => _fromRow(r as Map<String, dynamic>, coords))
        .toList();
  }

  /// The facets behind the applicant filters (0117), keyed by application id,
  /// or null when the plan does not include them: the page then shows the
  /// plain list and the locked chips. Offline (tests) there is no plan.
  Future<Map<String, ApplicantFacet>?> facetsForJob(String jobId) async {
    if (!_live) return null;
    try {
      final rows = await _ref
          .read(supabaseClientProvider)
          .rpc('job_applicant_facets', params: {'p_job_id': jobId});
      return {
        for (final r in rows as List)
          (r as Map<String, dynamic>)['application_id'] as String:
              ApplicantFacet.fromRow(r),
      };
    } catch (_) {
      // entitlement_required (no plan) or a transient failure: the list
      // still works, only the filters stay locked.
      return null;
    }
  }

  /// Worker coordinates for the caller's applicants, via the `is_job_owner`-
  /// gated `applicant_locations` view (migration 0027). Keyed by applicant id.
  /// Coords are no longer in `profiles_public`, so they only reach the employer
  /// who owns the job. Best-effort: an empty map degrades to "no distance".
  Future<Map<String, ({double? lat, double? lng})>> _coords() async {
    try {
      final rows = await _ref
          .read(supabaseClientProvider)
          .from('applicant_locations')
          .select('applicant_id, lat, lng');
      final m = <String, ({double? lat, double? lng})>{};
      for (final e in rows as List) {
        final mm = e as Map<String, dynamic>;
        final id = mm['applicant_id'] as String?;
        if (id == null) continue;
        m[id] = (
          lat: (mm['lat'] as num?)?.toDouble(),
          lng: (mm['lng'] as num?)?.toDouble(),
        );
      }
      return m;
    } catch (_) {
      return const {};
    }
  }

  Future<List<StatusEvent>> statusHistory(String applicationId) async {
    if (!_live) {
      final i = _offlineStore.indexWhere((a) => a.id == applicationId);
      return i == -1 ? const [] : _offlineStore[i].history;
    }
    final rows = await _ref
        .read(supabaseClientProvider)
        .from('application_status_history')
        .select()
        .eq('application_id', applicationId)
        .order('changed_at');
    return (rows as List)
        .map(
          (r) => StatusEvent(
            status:
                ApplicationStatus.fromWire(r['status'] as String?) ??
                ApplicationStatus.submitted,
            note: r['note'] as String?,
            changedAt:
                DateTime.tryParse('${r['changed_at']}') ?? DateTime.now(),
          ),
        )
        .toList();
  }

  /// Advances an application to [status] by appending to its history; the DB
  /// trigger denormalizes `current_status`.
  Future<void> updateStatus(
    String applicationId,
    ApplicationStatus status, {
    String? note,
  }) async {
    if (!_live) {
      final i = _offlineStore.indexWhere((a) => a.id == applicationId);
      if (i == -1) return;
      final event = StatusEvent(
        status: status,
        note: note,
        changedAt: DateTime.now(),
      );
      _offlineStore[i] = _offlineStore[i].copyWith(
        status: status,
        history: [..._offlineStore[i].history, event],
      );
      return;
    }
    final client = _ref.read(supabaseClientProvider);
    await client.from('application_status_history').insert({
      'application_id': applicationId,
      'status': status.wire,
      'changed_by': client.auth.currentUser?.id,
      if (note != null && note.isNotEmpty) 'note': note,
    });
  }

  Applicant _fromRow(
    Map<String, dynamic> r,
    Map<String, ({double? lat, double? lng})> coords,
  ) {
    final job = r['jobs'] as Map<String, dynamic>?;
    final profile = r['profiles_public'] as Map<String, dynamic>?;
    double? d(Object? v) => (v as num?)?.toDouble();
    final workerId = (r['applicant_id'] ?? '') as String;
    final c = coords[workerId];
    return Applicant(
      id: r['id'] as String,
      jobId: (r['job_id'] ?? '') as String,
      workerId: workerId,
      jobTitle: (job?['title'] ?? '') as String,
      name: (profile?['full_name'] ?? '') as String,
      headline: profile?['headline'] as String?,
      avatarUrl: profile?['avatar_url'] as String?,
      status:
          ApplicationStatus.fromWire(r['current_status'] as String?) ??
          ApplicationStatus.submitted,
      appliedAt: DateTime.tryParse('${r['applied_at']}') ?? DateTime.now(),
      coverLetter: r['cover_letter'] as String?,
      screeningQA: _screeningQA(job?['screening_questions'], r['answers']),
      lat: c?.lat,
      lng: c?.lng,
      jobLat: d(job?['lat']),
      jobLng: d(job?['lng']),
      priority: r['priority'] == true,
    );
  }

  /// Zips a job's screening questions with an application's answers into
  /// display-ready (question, answer) pairs (booleans → 'yes'/'no').
  List<({String question, String answer})> _screeningQA(
    Object? questions,
    Object? answers,
  ) {
    final qs = questions is List ? questions : const [];
    final ans = answers is Map ? answers.cast<String, dynamic>() : const {};
    final out = <({String question, String answer})>[];
    for (final q in qs) {
      if (q is! Map) continue;
      final id = q['id'] as String?;
      if (id == null || !ans.containsKey(id)) continue;
      final v = ans[id];
      final a = v is bool ? (v ? 'yes' : 'no') : '$v';
      if (a.trim().isEmpty) continue;
      out.add((question: (q['label'] ?? '') as String, answer: a));
    }
    return out;
  }

  /// The candidate's certifications, for the applicant screen.
  ///
  /// Scoped explicitly to [profileId]: a plain `select()` would lean on RLS,
  /// which for an employer legitimately covers *every* candidate who applied
  /// to them — right for the database, wrong for one applicant's screen.
  ///
  /// Read access comes from the `is_recruiter_of()` policy in 0077; the
  /// attached file is signed separately when the employer opens it.
  Future<List<Certification>> certificationsOf(String profileId) async {
    if (!_live || profileId.isEmpty) return const [];
    final rows = await _ref
        .read(supabaseClientProvider)
        .from('certifications')
        .select()
        .eq('profile_id', profileId)
        .order('issued_date', ascending: false);
    return (rows as List)
        .map((e) => Certification.fromMap(e as Map<String, dynamic>))
        .toList();
  }

  /// The candidate's work history, most recent first.
  ///
  /// Scoped to [profileId] for the same reason as [certificationsOf]: an
  /// employer's RLS view legitimately spans every candidate who applied to
  /// them, which is not what one applicant's screen should show.
  Future<List<Experience>> experiencesOf(String profileId) async {
    if (!_live || profileId.isEmpty) return const [];
    final rows = await _ref
        .read(supabaseClientProvider)
        .from('experiences')
        .select()
        .eq('profile_id', profileId)
        .order('start_date', ascending: false);
    return (rows as List)
        .map((e) => Experience.fromMap(e as Map<String, dynamic>))
        .toList();
  }

  /// The candidate's education, most recent first.
  Future<List<Education>> educationsOf(String profileId) async {
    if (!_live || profileId.isEmpty) return const [];
    final rows = await _ref
        .read(supabaseClientProvider)
        .from('educations')
        .select()
        .eq('profile_id', profileId)
        .order('start_date', ascending: false);
    return (rows as List)
        .map((e) => Education.fromMap(e as Map<String, dynamic>))
        .toList();
  }

  /// The vacancy's requirements against the candidate's résumé (the same
  /// `get_applicant_resume` RPC the web applicant page reads, which re-checks
  /// that the caller recruits for this candidate). Null offline or when
  /// either side cannot be read — the card is then simply not shown.
  Future<RequirementMatch?> requirementMatchFor({
    required String jobId,
    required String profileId,
  }) async {
    if (!_live || jobId.isEmpty || profileId.isEmpty) return null;
    final client = _ref.read(supabaseClientProvider);
    final results = await Future.wait<dynamic>([
      client
          .from('jobs')
          .select(
            'skills_required, languages, salary_min, salary_max, currency',
          )
          .eq('id', jobId)
          .maybeSingle(),
      client.rpc('get_applicant_resume', params: {'p_applicant_id': profileId}),
    ]);
    final job = results[0] as Map<String, dynamic>?;
    final cv = results[1];
    if (job == null || cv is! Map) return null;
    List<String> strings(Object? v) => v is List
        ? [
            for (final e in v)
              if (e is String) e,
          ]
        : const [];
    final langs = job['languages'];
    final cvLangs = cv['languages'];
    return requirementMatch(
      jobSkills: strings(job['skills_required']),
      jobLanguageCodes: [
        if (langs is List)
          for (final l in langs)
            if (l is Map && l['code'] is String) l['code'] as String,
      ],
      salaryMin: job['salary_min'] as num?,
      salaryMax: job['salary_max'] as num?,
      currency: (job['currency'] as String?) ?? 'UZS',
      candidateSkills: strings(cv['skills']),
      candidateLanguages: {
        if (cvLangs is Map)
          for (final e in cvLangs.entries)
            if (e.value is String) '${e.key}': e.value as String,
      },
      desiredPayMin: cv['desired_pay_min'] as num?,
      desiredPayCurrency: (cv['desired_pay_currency'] as String?) ?? 'UZS',
    );
  }

  void _seedOffline() {
    if (_seeded) return;
    _seeded = true;
    _offlineStore.addAll(seedApplicants());
  }
}

final applicantsRepositoryProvider = Provider<ApplicantsRepository>(
  (ref) => ApplicantsRepository(ref),
);

/// All applicants across the employer's jobs (the Applicants inbox tab).
final allApplicantsProvider = FutureProvider<List<Applicant>>(
  (ref) => ref.read(applicantsRepositoryProvider).allApplicants(),
);

/// One application's status history, oldest first — the applicant page's
/// timeline. (`Applicant.history` is filled only offline; the live rows come
/// from `application_status_history`, which the job's owner may read.)
final applicantHistoryProvider = FutureProvider.autoDispose
    .family<List<StatusEvent>, String>(
      (ref, applicationId) =>
          ref.read(applicantsRepositoryProvider).statusHistory(applicationId),
    );

/// Applicants for a single job.
/// The applicant-filter facets of one job; null = locked (no plan).
final jobApplicantFacetsProvider = FutureProvider.autoDispose
    .family<Map<String, ApplicantFacet>?, String>(
      (ref, jobId) =>
          ref.read(applicantsRepositoryProvider).facetsForJob(jobId),
    );

final jobApplicantsProvider = FutureProvider.family<List<Applicant>, String>(
  (ref, jobId) =>
      ref.read(applicantsRepositoryProvider).applicantsForJob(jobId),
);

/// One candidate's certifications, keyed by their profile id.
final applicantCertificationsProvider =
    FutureProvider.family<List<Certification>, String>(
      (ref, profileId) =>
          ref.read(applicantsRepositoryProvider).certificationsOf(profileId),
    );

/// One candidate's work history, keyed by their profile id.
final applicantExperiencesProvider =
    FutureProvider.family<List<Experience>, String>(
      (ref, profileId) =>
          ref.read(applicantsRepositoryProvider).experiencesOf(profileId),
    );

/// One candidate's education, keyed by their profile id.
final applicantEducationsProvider =
    FutureProvider.family<List<Education>, String>(
      (ref, profileId) =>
          ref.read(applicantsRepositoryProvider).educationsOf(profileId),
    );

/// Requirement match for one applicant on one vacancy.
final applicantMatchProvider =
    FutureProvider.family<
      RequirementMatch?,
      ({String jobId, String profileId})
    >(
      (ref, key) => ref
          .read(applicantsRepositoryProvider)
          .requirementMatchFor(jobId: key.jobId, profileId: key.profileId),
    );
