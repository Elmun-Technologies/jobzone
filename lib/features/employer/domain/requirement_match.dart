/// How an applicant's résumé lines up with what the vacancy asks for — only
/// the requirements the employer actually set, compared with what the
/// candidate actually wrote. A requirement the résumé is silent on counts as
/// not met; one the vacancy does not set is not shown.
///
/// The web's `requirementMatch` (webapp/src/lib/requirement-match.ts) is the
/// same rule, so both clients agree.
library;

enum MatchKey { skills, languages, pay }

class MatchRow {
  const MatchRow({
    required this.key,
    required this.met,
    this.have = 0,
    this.need = 0,
    this.missing = const [],
    this.want = 0,
    this.offer = 0,
    this.currency = '',
  });

  final MatchKey key;
  final bool met;

  /// Skills / languages: how many of the required are present.
  final int have;
  final int need;

  /// Languages: required codes the candidate does not speak.
  final List<String> missing;

  /// Pay: the candidate's expectation and the top of the offer.
  final num want;
  final num offer;
  final String currency;
}

class RequirementMatch {
  const RequirementMatch(this.rows);
  final List<MatchRow> rows;
  int get met => rows.where((r) => r.met).length;
  int get total => rows.length;
}

String _norm(String s) => s.trim().toLowerCase();

RequirementMatch requirementMatch({
  required List<String> jobSkills,
  required List<String> jobLanguageCodes,
  required num? salaryMin,
  required num? salaryMax,
  required String currency,
  required List<String> candidateSkills,
  required Map<String, String> candidateLanguages,
  required num? desiredPayMin,
  required String desiredPayCurrency,
}) {
  final rows = <MatchRow>[];

  final need = {for (final s in jobSkills) _norm(s)}..remove('');
  if (need.isNotEmpty) {
    final has = {for (final s in candidateSkills) _norm(s)};
    final have = need.where(has.contains).length;
    rows.add(
      MatchRow(
        key: MatchKey.skills,
        met: have == need.length,
        have: have,
        need: need.length,
      ),
    );
  }

  final codes = {for (final c in jobLanguageCodes) _norm(c)}..remove('');
  if (codes.isNotEmpty) {
    final spoken = {
      for (final e in candidateLanguages.entries)
        if (e.value.isNotEmpty && e.value != 'none') _norm(e.key),
    };
    final missing = [
      for (final c in codes)
        if (!spoken.contains(c)) c,
    ];
    rows.add(
      MatchRow(
        key: MatchKey.languages,
        met: missing.isEmpty,
        have: codes.length - missing.length,
        need: codes.length,
        missing: missing,
      ),
    );
  }

  // Pay is comparable only in one currency; the top of the offered range is
  // what the expectation must fit under.
  final offer = salaryMax ?? salaryMin;
  if (offer != null &&
      offer > 0 &&
      desiredPayMin != null &&
      desiredPayMin > 0 &&
      _norm(currency) == _norm(desiredPayCurrency)) {
    rows.add(
      MatchRow(
        key: MatchKey.pay,
        met: desiredPayMin <= offer,
        want: desiredPayMin,
        offer: offer,
        currency: currency,
      ),
    );
  }

  return RequirementMatch(rows);
}
