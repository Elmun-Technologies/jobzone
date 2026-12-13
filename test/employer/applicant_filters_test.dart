import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/employer/data/mock_applicants.dart';
import 'package:jobzone/features/employer/domain/applicant_filters.dart';

// Twin of webapp tests/applicant-filters.test.ts.
void main() {
  final list = seedApplicants().take(4).toList();
  final ids = [for (final a in list) a.id];

  test('without facets (no plan) the list comes back as it is', () {
    expect(
      applyApplicantFilters(
        list,
        null,
        filters: {ApplicantFilter.verified},
        screeningSort: true,
      ),
      same(list),
    );
  });

  test('filters on every chosen facet', () {
    final facets = {
      ids[0]: ApplicantFacet(
        applicationId: ids[0],
        workerVerified: true,
        experienceCount: 2,
      ),
      ids[1]: ApplicantFacet(applicationId: ids[1], experienceLevel: '1_3'),
      ids[2]: ApplicantFacet(
        applicationId: ids[2],
        experienceLevel: 'none',
        certificateCount: 1,
      ),
      ids[3]: ApplicantFacet(applicationId: ids[3], workerVerified: true),
    };
    List<String> pick(Set<ApplicantFilter> f) => [
      for (final a in applyApplicantFilters(list, facets, filters: f)) a.id,
    ];
    expect(pick({ApplicantFilter.experienced}), [ids[0], ids[1]]);
    expect(pick({ApplicantFilter.verified, ApplicantFilter.experienced}), [
      ids[0],
    ]);
    expect(pick({ApplicantFilter.certified}), [ids[2]]);
    expect(pick({}), ids);
  });

  test('sorts by screening score, keeping the order on ties', () {
    final scores = [1, 3, 1, 3];
    final facets = {
      for (var i = 0; i < 4; i++)
        ids[i]: ApplicantFacet(
          applicationId: ids[i],
          screeningScore: scores[i],
        ),
    };
    expect(
      [
        for (final a in applyApplicantFilters(
          list,
          facets,
          screeningSort: true,
        ))
          a.id,
      ],
      [ids[1], ids[3], ids[0], ids[2]],
    );
  });

  test('reads a facets row', () {
    final f = ApplicantFacet.fromRow({
      'application_id': 'x',
      'worker_verified': true,
      'experience_count': 2,
      'experience_level': '3_5',
      'certificate_count': 1,
      'screening_score': null,
    });
    expect(f.workerVerified, isTrue);
    expect(f.hasExperience, isTrue);
    expect(f.screeningScore, isNull);
  });
}
