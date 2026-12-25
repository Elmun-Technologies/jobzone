/// AI screening (0121, 0123, 0125): pure readers of the RPC answers and the
/// rules the screens share. The candidate takes a test and an interview; the
/// employer sees a ranking. Nothing here decides anything: the numbers come
/// from the database, and the candidate's reader has no score to read.
///
/// Twin of the web `lib/ai-screening.ts` (same names, same fallbacks). Named
/// `ai_screening` because "screening" already means the employer's own yes/no
/// questions on the apply form.
library;

enum ScreeningStatus {
  invited,
  testing,
  interview,
  scoring,
  completed,
  declined,
  expired;

  /// An unknown status reads as closed, never as something to act on.
  static ScreeningStatus fromWire(Object? v) {
    for (final s in values) {
      if (s.name == v) return s;
    }
    return expired;
  }

  /// Whether the candidate still has something to do.
  bool get needsCandidate =>
      this == invited || this == testing || this == interview;
}

/// The interview runs in Uzbek or Russian; an English reader starts in Uzbek.
String screeningLangFor(String locale) => locale == 'ru' ? 'ru' : 'uz';

class TranscriptTurn {
  const TranscriptTurn({required this.fromCandidate, required this.text});
  final bool fromCandidate;
  final String text;
}

String _str(Object? v) => v is String ? v : '';

double? _num(Object? v) => v is num && v.isFinite ? v.toDouble() : null;

int? _int(Object? v) => v is num && v.isFinite ? v.round() : null;

List<String> _strings(Object? v) =>
    v is List ? v.whereType<String>().toList() : const [];

Map<String, dynamic>? _row(Object? data) {
  final v = data is List ? (data.isEmpty ? null : data.first) : data;
  return v is Map ? v.cast<String, dynamic>() : null;
}

List<TranscriptTurn> _transcript(Object? v) {
  if (v is! List) return const [];
  final out = <TranscriptTurn>[];
  for (final t in v) {
    if (t is! Map) continue;
    final text = _str(t['text']);
    if (text.isEmpty) continue;
    out.add(
      TranscriptTurn(fromCandidate: t['role'] == 'candidate', text: text),
    );
  }
  return out;
}

// ── The candidate ──────────────────────────────────────────────────────────

class TestQuestion {
  const TestQuestion({required this.prompt, required this.options});
  final String prompt;
  final List<String> options;
}

class RunningTest {
  const RunningTest({required this.deadline, required this.questions});
  final DateTime? deadline;
  final List<TestQuestion> questions;
}

class MyScreening {
  const MyScreening({
    required this.status,
    required this.lang,
    required this.jobId,
    required this.jobTitle,
    required this.companyName,
    required this.expiresAt,
    required this.testMinutes,
    required this.testSize,
    required this.test,
    required this.transcript,
  });

  final ScreeningStatus status;
  final String lang;
  final String jobId;
  final String jobTitle;
  final String companyName;
  final DateTime? expiresAt;
  final int testMinutes;
  final int testSize;

  /// Only while the test runs.
  final RunningTest? test;
  final List<TranscriptTurn> transcript;

  /// `my_screening(application)`; null when there is nothing to read.
  static MyScreening? read(Object? data) {
    final r = _row(data);
    if (r == null || _str(r['status']).isEmpty) return null;
    final test = r['test'];
    return MyScreening(
      status: ScreeningStatus.fromWire(r['status']),
      lang: r['lang'] == 'ru' ? 'ru' : 'uz',
      jobId: _str(r['job_id']),
      jobTitle: _str(r['job_title']),
      companyName: _str(r['company_name']),
      expiresAt: DateTime.tryParse(_str(r['expires_at'])),
      testMinutes: _int(r['test_minutes']) ?? 0,
      testSize: _int(r['test_size']) ?? 0,
      test: test is Map
          ? RunningTest(
              deadline: DateTime.tryParse(_str(test['deadline'])),
              questions: [
                for (final q
                    in test['items'] is List ? test['items'] as List : const [])
                  if (q is Map)
                    TestQuestion(
                      prompt: _str(q['prompt']),
                      options: _strings(q['options']),
                    ),
              ],
            )
          : null,
      transcript: _transcript(r['transcript']),
    );
  }
}

/// `my_screenings()`: application → where its screening stands.
Map<String, ScreeningStatus> readMyScreenings(Object? data) {
  final out = <String, ScreeningStatus>{};
  if (data is! List) return out;
  for (final r in data) {
    if (r is! Map) continue;
    final id = _str(r['application_id']);
    if (id.isNotEmpty) out[id] = ScreeningStatus.fromWire(r['status']);
  }
  return out;
}

/// Whole seconds left until [deadline] (never negative; 0 when unknown).
int secondsLeft(DateTime? deadline, DateTime now) {
  if (deadline == null) return 0;
  final ms = deadline.difference(now).inMilliseconds;
  return ms <= 0 ? 0 : (ms / 1000).ceil();
}

/// 754 → "12:34".
String screeningClock(int seconds) {
  final s = seconds < 0 ? 0 : seconds;
  return '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
}

/// The answers as the database wants them: one option index per question,
/// −1 for a question left open (it can never equal the key, so it is wrong).
List<int> testAnswers(int count, Map<int, int> chosen) => [
  for (var i = 0; i < count; i++)
    (chosen[i] != null && chosen[i]! >= 0) ? chosen[i]! : -1,
];

// ── The employer ───────────────────────────────────────────────────────────

enum Recommendation {
  strong,
  consider,
  weak;

  static Recommendation? fromWire(Object? v) {
    for (final r in values) {
      if (r.name == v) return r;
    }
    return null;
  }
}

Map<String, String> _names(Object? v) {
  final out = <String, String>{};
  if (v is Map) {
    v.forEach((k, x) {
      if (k is String && x is String && x.isNotEmpty) out[k] = x;
    });
  }
  return out;
}

/// A track's or competency's name in the reader's language (uz as fallback).
String localName(
  Map<String, String> name,
  String locale, [
  String fallback = '',
]) => name[locale] ?? name['uz'] ?? name['en'] ?? fallback;

class Competency {
  const Competency({
    required this.key,
    required this.name,
    required this.weight,
  });
  final String key;

  /// {uz, ru, en}: the track's own wording.
  final Map<String, String> name;
  final double weight;
}

class ScreeningTrack {
  const ScreeningTrack({
    required this.code,
    required this.categorySlugs,
    required this.name,
    required this.competencies,
    required this.testSize,
    required this.testMinutes,
  });

  final String code;
  final List<String> categorySlugs;
  final Map<String, String> name;
  final List<Competency> competencies;
  final int testSize;
  final int testMinutes;
}

/// `screening_tracks_public()`.
List<ScreeningTrack> readTracks(Object? data) {
  if (data is! List) return const [];
  final out = <ScreeningTrack>[];
  for (final r in data) {
    if (r is! Map) continue;
    final code = _str(r['code']);
    if (code.isEmpty) continue;
    out.add(
      ScreeningTrack(
        code: code,
        categorySlugs: _strings(r['category_slugs']),
        name: _names(r['name']),
        competencies: [
          for (final c
              in r['competencies'] is List
                  ? r['competencies'] as List
                  : const [])
            if (c is Map)
              Competency(
                key: _str(c['key']),
                name: _names(c['name']),
                weight: _num(c['weight']) ?? 1,
              ),
        ],
        testSize: _int(r['test_size']) ?? 0,
        testMinutes: _int(r['test_minutes']) ?? 0,
      ),
    );
  }
  return out;
}

/// The track a vacancy's category suggests, else the general one (0155), else
/// the first.
String suggestedTrack(List<ScreeningTrack> tracks, String? categorySlug) {
  if (tracks.isEmpty) return '';
  if (categorySlug != null) {
    for (final t in tracks) {
      if (t.categorySlugs.contains(categorySlug)) return t.code;
    }
  }
  for (final t in tracks) {
    if (t.code == 'general') return t.code;
  }
  return tracks.first.code;
}

class ScreeningPack {
  const ScreeningPack({required this.size, required this.priceUzs});
  final int size;
  final int priceUzs;
}

class ScreeningQuota {
  const ScreeningQuota({
    required this.enabled,
    required this.monthlyLimit,
    required this.used,
    required this.packBalance,
    required this.packs,
  });

  static const off = ScreeningQuota(
    enabled: false,
    monthlyLimit: 0,
    used: 0,
    packBalance: 0,
    packs: [],
  );

  final bool enabled;

  /// Interviews the plan gives a month; null = no limit.
  final int? monthlyLimit;
  final int used;
  final int packBalance;
  final List<ScreeningPack> packs;

  /// Interviews that can still be paid for (null = no limit).
  int? get interviewsLeft {
    final limit = monthlyLimit;
    if (limit == null) return null;
    final month = limit - used;
    return (month < 0 ? 0 : month) + (packBalance < 0 ? 0 : packBalance);
  }

  /// `my_screening_quota()`.
  static ScreeningQuota read(Object? data) {
    final r = _row(data) ?? const <String, dynamic>{};
    final packs = <ScreeningPack>[];
    final raw = r['packs'];
    if (raw is Map) {
      raw.forEach((k, v) {
        final size = int.tryParse('$k');
        final price = v is num ? v.round() : int.tryParse('$v');
        if (size != null && size > 0 && price != null && price > 0) {
          packs.add(ScreeningPack(size: size, priceUzs: price));
        }
      });
    }
    packs.sort((a, b) => a.size.compareTo(b.size));
    final limit = _int(r['monthly_limit']);
    return ScreeningQuota(
      enabled: r['enabled'] == true,
      monthlyLimit: limit == null || limit < 0 ? null : limit,
      used: _int(r['used']) ?? 0,
      packBalance: _int(r['pack_balance']) ?? 0,
      packs: packs,
    );
  }
}

class JobScreeningConfig {
  const JobScreeningConfig({
    required this.trackCode,
    required this.enabled,
    required this.shortlistSize,
  });
  final String trackCode;
  final bool enabled;
  final int shortlistSize;

  /// `job_screening_config(job)`; null when the vacancy never had it.
  static JobScreeningConfig? read(Object? data) {
    final r = _row(data);
    if (r == null || _str(r['track_code']).isEmpty) return null;
    return JobScreeningConfig(
      trackCode: _str(r['track_code']),
      enabled: r['enabled'] == true,
      shortlistSize: _int(r['shortlist_size']) ?? 5,
    );
  }
}

class CompetencyScore {
  const CompetencyScore({
    required this.key,
    required this.score,
    required this.evidence,
  });
  final String key;

  /// 1–5.
  final double score;
  final String evidence;
}

List<CompetencyScore> _scores(Object? v) {
  if (v is! Map) return const [];
  final out = <CompetencyScore>[];
  v.forEach((k, x) {
    if (k is! String || x is! Map) return;
    final score = _num(x['score']);
    if (score != null) {
      out.add(
        CompetencyScore(key: k, score: score, evidence: _str(x['evidence'])),
      );
    }
  });
  return out;
}

class ScreeningResult {
  const ScreeningResult({
    required this.applicationId,
    required this.applicantId,
    required this.fullName,
    required this.status,
    required this.testScore,
    required this.interviewScore,
    required this.overall,
    required this.recommendation,
    required this.summary,
    required this.flags,
    required this.rank,
    required this.shortlisted,
  });

  final String applicationId;
  final String applicantId;
  final String fullName;
  final ScreeningStatus status;
  final double? testScore;
  final double? interviewScore;
  final double? overall;
  final Recommendation? recommendation;
  final String summary;
  final List<String> flags;
  final int? rank;
  final bool shortlisted;
}

/// `job_screening_results(job)`, in the database's order (ranked first).
List<ScreeningResult> readResults(Object? data) {
  if (data is! List) return const [];
  return [
    for (final r in data)
      if (r is Map)
        ScreeningResult(
          applicationId: _str(r['application_id']),
          applicantId: _str(r['applicant_id']),
          fullName: _str(r['full_name']).trim(),
          status: ScreeningStatus.fromWire(r['status']),
          testScore: _num(r['test_score']),
          interviewScore: _num(r['interview_score']),
          overall: _num(r['overall']),
          recommendation: Recommendation.fromWire(r['recommendation']),
          summary: _str(r['summary']),
          flags: _strings(r['flags']),
          rank: _int(r['rank']),
          shortlisted: r['shortlisted'] == true,
        ),
  ];
}

/// How a vacancy's candidates split, for the line above the ranking.
({int completed, int inProgress, int notTaken}) resultCounts(
  List<ScreeningResult> rows,
) {
  var completed = 0, inProgress = 0, notTaken = 0;
  for (final r in rows) {
    if (r.status == ScreeningStatus.completed) {
      completed++;
    } else if (r.status == ScreeningStatus.declined ||
        r.status == ScreeningStatus.expired) {
      notTaken++;
    } else {
      inProgress++;
    }
  }
  return (completed: completed, inProgress: inProgress, notTaken: notTaken);
}

class TestAnswer {
  const TestAnswer({
    required this.prompt,
    required this.options,
    required this.competency,
    required this.correct,
    required this.answer,
  });
  final String prompt;
  final List<String> options;
  final String competency;
  final int? correct;
  final int? answer;
}

class ScreeningDetail {
  const ScreeningDetail({
    required this.status,
    required this.lang,
    required this.test,
    required this.testScore,
    required this.transcript,
    required this.scores,
    required this.interviewScore,
    required this.overall,
    required this.recommendation,
    required this.summary,
    required this.flags,
  });

  final ScreeningStatus status;
  final String lang;
  final List<TestAnswer> test;
  final double? testScore;
  final List<TranscriptTurn> transcript;
  final List<CompetencyScore> scores;
  final double? interviewScore;
  final double? overall;
  final Recommendation? recommendation;
  final String summary;
  final List<String> flags;

  /// `screening_detail(application)`.
  static ScreeningDetail? read(Object? data) {
    final r = _row(data);
    if (r == null || _str(r['status']).isEmpty) return null;
    return ScreeningDetail(
      status: ScreeningStatus.fromWire(r['status']),
      lang: r['lang'] == 'ru' ? 'ru' : 'uz',
      test: [
        for (final q in r['test'] is List ? r['test'] as List : const [])
          if (q is Map)
            TestAnswer(
              prompt: _str(q['prompt']),
              options: _strings(q['options']),
              competency: _str(q['competency']),
              correct: _int(q['correct']),
              answer: _int(q['answer']),
            ),
      ],
      testScore: _num(r['test_score']),
      transcript: _transcript(r['transcript']),
      scores: _scores(r['scores']),
      interviewScore: _num(r['interview_score']),
      overall: _num(r['overall']),
      recommendation: Recommendation.fromWire(r['recommendation']),
      summary: _str(r['summary']),
      flags: _strings(r['flags']),
    );
  }
}

/// Flags the screens have words for. The first two are the database's own
/// (0121: no interview could be paid for; 0123: the agent could not score);
/// the rest are the agent's observations.
const List<String> kKnownScreeningFlags = [
  'no_interview_quota',
  'scoring_failed',
  'evasive',
  'inconsistent',
  'off_topic',
  'low_engagement',
  'language_barrier',
  'possibly_assisted',
];

List<String> knownFlags(List<String> flags) => [
  for (final f in kKnownScreeningFlags)
    if (flags.contains(f)) f,
];

/// Why a candidate's step was refused, as the screens word it.
enum ScreeningCandidateError {
  closed,
  expired,
  timeOver,
  unavailable,
  rateLimited,
  failed,
}

/// Why an employer's change was refused.
enum ScreeningEmployerError { locked, disabled, insufficientFunds, failed }

/// A database refusal by the message it raised (0121).
ScreeningCandidateError candidateErrorOf(String message) {
  if (message.contains('screening_expired')) {
    return ScreeningCandidateError.expired;
  }
  if (message.contains('test_time_over')) {
    return ScreeningCandidateError.timeOver;
  }
  if (message.contains('screening_not_open') ||
      message.contains('not authorized')) {
    return ScreeningCandidateError.closed;
  }
  return ScreeningCandidateError.failed;
}

/// The agent function's refusal by its `error` code (0123).
ScreeningCandidateError agentErrorOf(String? code) => switch (code) {
  'not_open' || 'not_found' => ScreeningCandidateError.closed,
  'unavailable' => ScreeningCandidateError.unavailable,
  'rate_limited' => ScreeningCandidateError.rateLimited,
  _ => ScreeningCandidateError.failed,
};

ScreeningEmployerError employerErrorOf(String message) {
  if (message.contains('entitlement_required')) {
    return ScreeningEmployerError.locked;
  }
  if (message.contains('ai_screening_disabled')) {
    return ScreeningEmployerError.disabled;
  }
  if (message.contains('insufficient_funds')) {
    return ScreeningEmployerError.insufficientFunds;
  }
  return ScreeningEmployerError.failed;
}
