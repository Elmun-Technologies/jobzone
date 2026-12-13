import 'applicant.dart';

/// What `job_applicant_facets(job)` (migration 0117) tells about one
/// application. The database gives these only on a plan with
/// `applicant_filters`; [screeningScore] is null without
/// `screening_autosort`. Twin of `ApplicantFacet` (webapp
/// `lib/applicant-filters.ts`).
class ApplicantFacet {
  const ApplicantFacet({
    required this.applicationId,
    this.workerVerified = false,
    this.experienceCount = 0,
    this.experienceLevel,
    this.certificateCount = 0,
    this.screeningScore,
  });

  factory ApplicantFacet.fromRow(Map<String, dynamic> r) => ApplicantFacet(
    applicationId: r['application_id'] as String,
    workerVerified: r['worker_verified'] == true,
    experienceCount: (r['experience_count'] as num?)?.toInt() ?? 0,
    experienceLevel: r['experience_level'] as String?,
    certificateCount: (r['certificate_count'] as num?)?.toInt() ?? 0,
    screeningScore: (r['screening_score'] as num?)?.toInt(),
  );

  final String applicationId;
  final bool workerVerified;
  final int experienceCount;
  final String? experienceLevel;
  final int certificateCount;
  final int? screeningScore;

  bool get hasExperience =>
      experienceCount > 0 ||
      (experienceLevel != null && experienceLevel != 'none');
}

/// The applicant filters, in the order both clients show them.
enum ApplicantFilter { verified, experienced, certified }

bool _passes(ApplicantFacet f, ApplicantFilter filter) => switch (filter) {
  ApplicantFilter.verified => f.workerVerified,
  ApplicantFilter.experienced => f.hasExperience,
  ApplicantFilter.certified => f.certificateCount > 0,
};

/// Applies the filters and the screening sort to [list] (already in the
/// database's order: priority, then newest). Without [facets] (no plan) the
/// list comes back as it is. The sort is stable, so ties keep that order.
List<Applicant> applyApplicantFilters(
  List<Applicant> list,
  Map<String, ApplicantFacet>? facets, {
  Set<ApplicantFilter> filters = const {},
  bool screeningSort = false,
}) {
  if (facets == null) return list;
  final out = list.where((a) {
    final f = facets[a.id];
    if (f == null) return filters.isEmpty;
    return filters.every((k) => _passes(f, k));
  }).toList();
  if (!screeningSort) return out;
  int score(Applicant a) => facets[a.id]?.screeningScore ?? -1;
  final indexed = [for (var i = 0; i < out.length; i++) (i, out[i])];
  indexed.sort((x, y) {
    final c = score(y.$2).compareTo(score(x.$2));
    return c != 0 ? c : x.$1.compareTo(y.$1);
  });
  return [for (final e in indexed) e.$2];
}
