import '../../jobs/domain/job.dart';

/// A local navigation hint. The RPC rechecks the listing and ownership.
bool canFindCandidates(Job? job) =>
    job != null &&
    job.status == 'open' &&
    (job.expiresAt?.isAfter(DateTime.now()) ?? true);

/// Only the vacancy and an optional administrative area may enter this RPC.
/// There is deliberately no position, address or candidate contact in the type.
typedef HuntQuery = ({String jobId, String? region, String? district});

String? _text(Object? value) {
  if (value is! String || value.trim().isEmpty) return null;
  return value.trim();
}

String? _area(Object? region, Object? district) {
  final parts = {?_text(region), ?_text(district)};
  return parts.isEmpty ? null : parts.join(' · ');
}

class HuntVacancy {
  const HuntVacancy({required this.title, this.area});

  final String title;
  final String? area;

  /// Match the server's vacancy-first policy. A city alone is sufficient.
  static HuntVacancy? fromOwnedJob(Map<String, dynamic>? job) {
    if (job == null || job['status'] != 'open' || job['blocked_at'] != null) {
      return null;
    }
    final expires = job['expires_at'];
    if (expires != null &&
        DateTime.tryParse('$expires')?.isAfter(DateTime.now()) != true) {
      return null;
    }
    return HuntVacancy(
      title: job['title'] as String,
      area: _area(job['region'], job['district']) ?? _text(job['city']),
    );
  }

  HuntQuery query(String jobId, {String? region, String? district}) {
    final fallback = area == null ? _text(region) : null;
    return (
      jobId: jobId,
      region: fallback,
      district: fallback == null ? null : _text(district),
    );
  }
}

enum HuntLocation { none, region, districtOrCity }

/// Public match reasons returned by local_candidates. The score is expressed
/// in server points (3 location + 3 role + 2 experience + 3 skills).
class HuntCandidate {
  const HuntCandidate({
    required this.id,
    required this.score,
    this.name,
    this.headline,
    this.desiredArea,
    this.verified = false,
    this.roleMatch = false,
    this.skillsMatched = 0,
    this.location = HuntLocation.none,
  });

  factory HuntCandidate.fromMap(Map<String, dynamic> row) {
    final id = _text(row['id']);
    if (id == null) throw const FormatException('Missing candidate id');
    return HuntCandidate(
      id: id,
      name: _text(row['full_name']),
      headline: _text(row['headline']),
      desiredArea: _area(row['desired_region'], row['desired_district']),
      verified: row['worker_verified'] == true,
      roleMatch: row['role_match'] == true,
      skillsMatched: (row['skills_matched'] as num?)?.toInt() ?? 0,
      score: (row['score'] as num).toInt(),
      location: switch (row['location_level']) {
        2 => HuntLocation.districtOrCity,
        1 => HuntLocation.region,
        _ => HuntLocation.none,
      },
    );
  }

  final String id;
  final String? name;
  final String? headline;
  final String? desiredArea;
  final bool verified;
  final bool roleMatch;
  final int skillsMatched;
  final int score;
  final HuntLocation location;
}

sealed class HuntInviteResult {
  const HuntInviteResult();
}

class HuntInvited extends HuntInviteResult {
  const HuntInvited();
}

class HuntLimit extends HuntInviteResult {
  const HuntLimit(this.count);
  final int count;
}

class HuntUnavailable extends HuntInviteResult {
  const HuntUnavailable({required this.vacancy});
  final bool vacancy;
}
