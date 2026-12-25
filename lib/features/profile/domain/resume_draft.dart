/// The résumé as the agent works on it (twin of the web's
/// `lib/resume-agent.ts`): what is sent to the `resume-agent` edge function,
/// how its answer goes back in, and what `save_my_resume` stores. Name, phone
/// and place are never sent; an entry the agent does not mention stays.
library;

/// Enough for a good résumé, short enough to finish on a phone.
const kMaxAgentQuestions = 8;
const kMaxResumeFileBytes = 10 * 1024 * 1024;
const kExperienceLevels = ['none', 'under_1', '1_3', '3_5', '5_plus'];

String _text(Object? v) => v is String ? v.trim() : '';
String? _orNull(String v) => v.trim().isEmpty ? null : v.trim();
int? _int(Object? v) => v is num ? v.toInt() : null;
List<Map<String, dynamic>> _maps(Object? v) => [
  if (v is List)
    for (final e in v)
      if (e is Map) e.cast<String, dynamic>(),
];
List<String> _texts(Object? v) => [
  if (v is List)
    for (final e in v)
      if (_text(e).isNotEmpty) _text(e),
];

int? _yearOf(Object? date) => date is String && date.length >= 4
    ? int.tryParse(date.substring(0, 4))
    : null;
int? _monthOf(Object? date) => date is String && date.length >= 7
    ? int.tryParse(date.substring(5, 7))
    : null;
String? _date(int? year, [int? month]) => year == null
    ? null
    : '${year.toString().padLeft(4, '0')}-'
          '${(month ?? 1).toString().padLeft(2, '0')}-01';

class DraftWork {
  const DraftWork({
    this.id,
    required this.title,
    this.companyName = '',
    this.description = '',
    this.startYear,
    this.startMonth,
    this.endYear,
    this.endMonth,
    this.current = false,
  });

  final String? id;
  final String title;
  final String companyName;
  final String description;
  final int? startYear;
  final int? startMonth;
  final int? endYear;
  final int? endMonth;
  final bool current;

  factory DraftWork.fromRow(Map<String, dynamic> r) => DraftWork(
    id: r['id'] as String?,
    title: _text(r['title']),
    companyName: _text(r['company_name']),
    description: _text(r['description']),
    startYear: _yearOf(r['start_date']),
    startMonth: _monthOf(r['start_date']),
    endYear: _yearOf(r['end_date']),
    endMonth: _monthOf(r['end_date']),
    current: r['is_current'] == true,
  );

  factory DraftWork.fromAgent(Map<String, dynamic> r, String? id) => DraftWork(
    id: id,
    title: _text(r['title']),
    companyName: _text(r['companyName']),
    description: _text(r['description']),
    startYear: _int(r['startYear']),
    startMonth: _int(r['startMonth']),
    endYear: _int(r['endYear']),
    endMonth: _int(r['endMonth']),
    current: r['current'] == true,
  );

  Map<String, dynamic> toAgent() => {
    'title': title,
    'companyName': companyName,
    'description': description,
    'startYear': startYear,
    'startMonth': startMonth,
    'endYear': endYear,
    'endMonth': endMonth,
    'current': current,
  };

  Map<String, dynamic> toRow() => {
    'id': id,
    'title': title,
    'company_name': _orNull(companyName),
    'description': _orNull(description),
    'start_date': _date(startYear, startMonth),
    'end_date': current ? null : _date(endYear, endMonth),
    'is_current': current,
  };
}

class DraftSchool {
  const DraftSchool({
    this.id,
    required this.institution,
    this.degree = '',
    this.field = '',
    this.startYear,
    this.endYear,
    this.current = false,
  });

  final String? id;
  final String institution;
  final String degree;
  final String field;
  final int? startYear;
  final int? endYear;
  final bool current;

  factory DraftSchool.fromRow(Map<String, dynamic> r) => DraftSchool(
    id: r['id'] as String?,
    institution: _text(r['school']),
    degree: _text(r['degree']),
    field: _text(r['field']),
    startYear: _yearOf(r['start_date']),
    endYear: _yearOf(r['end_date']),
    current: r['is_current'] == true,
  );

  factory DraftSchool.fromAgent(Map<String, dynamic> r, String? id) =>
      DraftSchool(
        id: id,
        institution: _text(r['institution']),
        degree: _text(r['degree']),
        field: _text(r['field']),
        startYear: _int(r['startYear']),
        endYear: _int(r['endYear']),
        current: r['current'] == true,
      );

  Map<String, dynamic> toAgent() => {
    'institution': institution,
    'degree': degree,
    'field': field,
    'startYear': startYear,
    'endYear': endYear,
    'current': current,
  };

  Map<String, dynamic> toRow() => {
    'id': id,
    'school': institution,
    'degree': _orNull(degree),
    'field': _orNull(field),
    'start_date': _date(startYear),
    'end_date': current ? null : _date(endYear),
    'is_current': current,
  };
}

class DraftCertificate {
  const DraftCertificate({
    this.id,
    required this.name,
    this.organization = '',
    this.issuedYear,
    this.expiryDate,
  });

  final String? id;
  final String name;
  final String organization;
  final int? issuedYear;

  /// The agent does not ask for it, so it goes back as it was stored.
  final String? expiryDate;

  factory DraftCertificate.fromRow(Map<String, dynamic> r) => DraftCertificate(
    id: r['id'] as String?,
    name: _text(r['name']),
    organization: _text(r['issuer']),
    issuedYear: _yearOf(r['issued_date']),
    expiryDate: r['expiry_date'] as String?,
  );

  Map<String, dynamic> toAgent() => {
    'name': name,
    'organization': organization,
    'issuedYear': issuedYear,
  };

  Map<String, dynamic> toRow() => {
    'id': id,
    'name': name,
    'issuer': _orNull(organization),
    'issued_date': _date(issuedYear),
    'expiry_date': expiryDate,
  };
}

class ResumeDraft {
  const ResumeDraft({
    this.profile = const {},
    this.fullName = '',
    this.positions = const [],
    this.experienceLevel = '',
    this.summary = '',
    this.summaryByAi = false,
    this.skills = const [],
    this.work = const [],
    this.schools = const [],
    this.certificates = const [],
    this.languages = const {},
    this.pay,
    this.currency = 'UZS',
  });

  /// The stored profile row: what the agent has no business with (phone,
  /// place) is written back from here unchanged.
  final Map<String, dynamic> profile;
  final String fullName;
  final List<String> positions;
  final String experienceLevel;
  final String summary;
  final bool summaryByAi;
  final List<String> skills;
  final List<DraftWork> work;
  final List<DraftSchool> schools;
  final List<DraftCertificate> certificates;
  final Map<String, String> languages;
  final num? pay;
  final String currency;

  bool get isEmpty =>
      positions.isEmpty && work.isEmpty && skills.isEmpty && summary.isEmpty;

  factory ResumeDraft.fromRows({
    required Map<String, dynamic> profile,
    List<Map<String, dynamic>> experiences = const [],
    List<Map<String, dynamic>> educations = const [],
    List<Map<String, dynamic>> certifications = const [],
    List<String> skills = const [],
  }) {
    final wanted = _texts(profile['desired_positions']);
    final headline = _text(profile['headline']);
    final summary = _text(profile['summary']);
    final languages = profile['languages'];
    final pay = profile['desired_pay_min'];
    return ResumeDraft(
      profile: profile,
      fullName: _text(profile['full_name']),
      positions: wanted.isNotEmpty
          ? wanted
          : [if (headline.isNotEmpty) headline],
      experienceLevel: _text(profile['experience_level']),
      // The app's own "About me" is the bio.
      summary: summary.isNotEmpty ? summary : _text(profile['bio']),
      summaryByAi: profile['summary_ai_generated'] == true,
      skills: skills,
      work: [
        for (final r in experiences)
          if (_text(r['title']).isNotEmpty) DraftWork.fromRow(r),
      ],
      schools: [
        for (final r in educations)
          if (_text(r['school']).isNotEmpty) DraftSchool.fromRow(r),
      ],
      certificates: [
        for (final r in certifications)
          if (_text(r['name']).isNotEmpty) DraftCertificate.fromRow(r),
      ],
      languages: {
        if (languages is Map)
          for (final e in languages.entries)
            if (e.value is String) '${e.key}': e.value as String,
      },
      pay: pay is num && pay > 0 ? pay : null,
      currency: profile['desired_pay_currency'] == 'USD' ? 'USD' : 'UZS',
    );
  }

  Map<String, dynamic> toAgent() => {
    'positions': positions,
    'experienceLevel': experienceLevel,
    'summary': summary,
    'skills': skills,
    'experiences': [for (final e in work) e.toAgent()],
    'educations': [for (final e in schools) e.toAgent()],
    'certificates': [for (final e in certificates) e.toAgent()],
    'languages': languages,
    // The agent speaks in soʻm; an amount in dollars stays as it is.
    'expectedSalary': currency == 'USD' ? null : pay?.toInt(),
  };

  /// The agent returns the entries it was given first and in order, new ones
  /// after them, so an entry keeps its id by its place.
  ResumeDraft withAgent(Map<String, dynamic> raw, {String fileName = ''}) {
    final said = _texts(raw['positions']).take(3).toList();
    final level = _text(raw['experienceLevel']);
    final about = _text(raw['summary']);
    final langs = raw['languages'];
    final asked = raw['expectedSalary'];
    final works = _maps(raw['experiences']);
    final studies = _maps(raw['educations']);
    final certs = _maps(raw['certificates']);
    return ResumeDraft(
      profile: profile,
      fullName: fullName.isNotEmpty ? fullName : fileName,
      positions: said.isNotEmpty ? said : positions,
      experienceLevel: kExperienceLevels.contains(level)
          ? level
          : experienceLevel,
      summary: about,
      summaryByAi: about.isNotEmpty && (summaryByAi || about != summary),
      skills: _texts(raw['skills']),
      work: [
        for (final (i, e) in works.indexed)
          DraftWork.fromAgent(e, i < work.length ? work[i].id : null),
      ],
      schools: [
        for (final (i, e) in studies.indexed)
          DraftSchool.fromAgent(e, i < schools.length ? schools[i].id : null),
      ],
      certificates: [
        for (final (i, e) in certs.indexed)
          DraftCertificate(
            id: i < certificates.length ? certificates[i].id : null,
            name: _text(e['name']),
            organization: _text(e['organization']),
            issuedYear: _int(e['issuedYear']),
            expiryDate: i < certificates.length
                ? certificates[i].expiryDate
                : null,
          ),
      ],
      languages: langs is Map
          ? {
              for (final e in langs.entries)
                if (e.value is String) '${e.key}': e.value as String,
            }
          : languages,
      pay: currency != 'USD' && asked is num ? asked : pay,
      currency: currency,
    );
  }

  /// What `save_my_resume` takes. It replaces the whole résumé, so everything
  /// it could clear is in here.
  Map<String, dynamic> toPayload() => {
    'expect_fresh': false,
    'positions': positions,
    'full_name': _orNull(fullName),
    'desired_region': profile['desired_region'],
    'desired_district': profile['desired_district'],
    'city': profile['city'],
    'phone': profile['phone'],
    'experience_level': _orNull(experienceLevel),
    'desired_pay_min': pay,
    'desired_pay_currency': currency,
    'languages': languages,
    'summary': _orNull(summary),
    'summary_ai_generated': summaryByAi,
    'experiences': [for (final e in work) e.toRow()],
    'educations': [for (final e in schools) e.toRow()],
    'certifications': [for (final e in certificates) e.toRow()],
  };
}

/// One message of the talk.
typedef AgentMessage = ({bool mine, String text});

enum ResumeAgentError {
  unsupportedType('unsupported_type'),
  fileTooLarge('file_too_large'),
  limit('limit'),
  unavailable('unavailable'),
  failed('failed');

  const ResumeAgentError(this.wire);
  final String wire;

  static ResumeAgentError fromWire(Object? v) =>
      values.firstWhere((e) => e.wire == v, orElse: () => failed);
}

class ResumeAgentException implements Exception {
  const ResumeAgentException(this.error);
  final ResumeAgentError error;
}

class AgentReply {
  const AgentReply({
    required this.draft,
    this.question = '',
    this.options = const [],
    this.done = false,
  });

  final ResumeDraft draft;
  final String question;
  final List<String> options;
  final bool done;

  /// Throws what the server said instead when there is no answer.
  factory AgentReply.read(ResumeDraft before, Map<String, dynamic> data) {
    final raw = data['draft'];
    if (data['available'] != true || raw is! Map) {
      throw ResumeAgentException(ResumeAgentError.fromWire(data['reason']));
    }
    return AgentReply(
      draft: before.withAgent(
        raw.cast<String, dynamic>(),
        fileName: _text(data['fullName']),
      ),
      question: _text(data['question']),
      options: _texts(data['options']).take(4).toList(),
      done: data['done'] == true,
    );
  }
}
