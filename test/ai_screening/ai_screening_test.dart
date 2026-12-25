import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/ai_screening/domain/ai_screening.dart';

/// Twin of `webapp/tests/ai-screening.test.ts`: the same answers read the
/// same way on both clients.
void main() {
  group('AI screening: the candidate', () {
    test('reads the session without anything that scores the candidate', () {
      final s = MyScreening.read({
        'status': 'testing',
        'lang': 'ru',
        'job_id': 'j1',
        'job_title': 'Kassir',
        'company_name': 'Market',
        'expires_at': '2026-12-20T10:00:00Z',
        'test_minutes': 12,
        'test_size': 2,
        'test': {
          'deadline': '2026-12-17T10:12:00Z',
          'items': [
            {
              'prompt': '2+2?',
              'options': ['3', '4'],
            },
            {
              'prompt': 'Qaytim?',
              'options': ['1', '2', '3'],
            },
          ],
        },
        'transcript': <Object>[],
        // Even if a score were sent, the candidate's shape has no place for
        // it (MyScreening has no such field to read it into).
        'overall': 91,
        'test_score': 100,
      })!;
      expect(s.status, ScreeningStatus.testing);
      expect(s.lang, 'ru');
      expect(s.jobTitle, 'Kassir');
      expect(s.companyName, 'Market');
      expect(s.testMinutes, 12);
      expect(s.expiresAt, DateTime.utc(2026, 12, 20, 10));
      expect(s.test!.deadline, DateTime.utc(2026, 12, 17, 10, 12));
      expect(s.test!.questions, hasLength(2));
      expect(s.test!.questions[1].options, ['1', '2', '3']);
    });

    test('has no test outside the testing step and keeps the conversation', () {
      final s = MyScreening.read([
        {
          'status': 'interview',
          'test': null,
          'transcript': [
            {'role': 'agent', 'text': 'Salom', 'at': 'x'},
            {'role': 'candidate', 'text': 'Salom!'},
            {'role': 'agent', 'text': ''},
            {'role': 'system', 'text': 'odd role reads as the agent'},
          ],
        },
      ])!;
      expect(s.test, isNull);
      expect(s.transcript.map((t) => (t.fromCandidate, t.text)), [
        (false, 'Salom'),
        (true, 'Salom!'),
        (false, 'odd role reads as the agent'),
      ]);
      expect(MyScreening.read(null), isNull);
      expect(MyScreening.read(<String, dynamic>{}), isNull);
      expect(MyScreening.read(<Object>[]), isNull);
      // A status this build does not know is treated as closed, not as open.
      expect(
        MyScreening.read({'status': 'paused'})!.status,
        ScreeningStatus.expired,
      );
    });

    test('asks the candidate to go on only while a step is theirs', () {
      final map = readMyScreenings([
        {'application_id': 'a1', 'status': 'invited'},
        {'application_id': 'a2', 'status': 'scoring'},
        {'application_id': 'a3', 'status': 'completed'},
        {'application_id': '', 'status': 'invited'},
      ]);
      expect(map, hasLength(3));
      expect(map['a1']!.needsCandidate, isTrue);
      expect(ScreeningStatus.testing.needsCandidate, isTrue);
      expect(ScreeningStatus.interview.needsCandidate, isTrue);
      expect(map['a2']!.needsCandidate, isFalse);
      expect(map['a3']!.needsCandidate, isFalse);
      expect(ScreeningStatus.declined.needsCandidate, isFalse);
      expect(ScreeningStatus.expired.needsCandidate, isFalse);
      expect(map['none'], isNull);
      expect(readMyScreenings(null), isEmpty);
    });

    test("counts the test's time down and never below zero", () {
      final now = DateTime.utc(2026, 12, 17, 10);
      expect(secondsLeft(DateTime.utc(2026, 12, 17, 10, 12, 34), now), 754);
      expect(secondsLeft(DateTime.utc(2026, 12, 17, 9), now), 0);
      expect(secondsLeft(null, now), 0);
      // A part of a second still shows as a second, as on the web.
      expect(secondsLeft(now.add(const Duration(milliseconds: 1)), now), 1);
      expect(screeningClock(754), '12:34');
      expect(screeningClock(9), '0:09');
      expect(screeningClock(-5), '0:00');
    });

    test('sends one answer per question, an open one as -1', () {
      expect(testAnswers(4, {0: 2, 2: 0}), [2, -1, 0, -1]);
      expect(testAnswers(0, {}), isEmpty);
      expect(testAnswers(2, {0: -3}), [-1, -1]);
    });

    test('interviews in Uzbek or Russian only', () {
      expect(screeningLangFor('ru'), 'ru');
      expect(screeningLangFor('uz'), 'uz');
      expect(screeningLangFor('en'), 'uz');
    });

    test('names a refusal the way the screens word it', () {
      expect(
        candidateErrorOf('screening_expired'),
        ScreeningCandidateError.expired,
      );
      expect(
        candidateErrorOf('test_time_over'),
        ScreeningCandidateError.timeOver,
      );
      expect(
        candidateErrorOf('screening_not_open'),
        ScreeningCandidateError.closed,
      );
      expect(
        candidateErrorOf('not authorized'),
        ScreeningCandidateError.closed,
      );
      expect(
        candidateErrorOf('answers_mismatch'),
        ScreeningCandidateError.failed,
      );
      // The agent's own codes (0123).
      expect(agentErrorOf('not_open'), ScreeningCandidateError.closed);
      expect(agentErrorOf('not_found'), ScreeningCandidateError.closed);
      expect(agentErrorOf('unavailable'), ScreeningCandidateError.unavailable);
      expect(agentErrorOf('rate_limited'), ScreeningCandidateError.rateLimited);
      expect(agentErrorOf('failed'), ScreeningCandidateError.failed);
      expect(agentErrorOf(null), ScreeningCandidateError.failed);
    });
  });

  group('AI screening: the employer', () {
    final tracks = readTracks([
      {
        'code': 'retail_sales',
        'category_slugs': ['retail'],
        'name': {'uz': 'Sotuvchi / kassir', 'ru': 'Продавец / кассир'},
        'competencies': [
          {
            'key': 'selling',
            'name': {'uz': 'Sotish', 'ru': 'Продажи'},
            'weight': 2,
          },
        ],
        'test_size': 8,
        'test_minutes': 12,
      },
      {
        'code': 'call_center',
        'category_slugs': ['call-center'],
        'name': <String, dynamic>{},
      },
      {'code': ''},
    ]);

    test("reads the tracks and names them in the reader's language", () {
      expect(tracks.map((t) => t.code), ['retail_sales', 'call_center']);
      expect(localName(tracks[0].name, 'ru'), 'Продавец / кассир');
      // No English name stored: Uzbek, the product's first language.
      expect(localName(tracks[0].name, 'en'), 'Sotuvchi / kassir');
      expect(localName(tracks[1].name, 'uz', 'call_center'), 'call_center');
      final c = tracks[0].competencies.single;
      expect(c.key, 'selling');
      expect(c.name, {'uz': 'Sotish', 'ru': 'Продажи'});
      expect(c.weight, 2);
      expect(tracks[0].testSize, 8);
      expect(tracks[0].testMinutes, 12);
    });

    test("suggests the track of the vacancy's category", () {
      expect(suggestedTrack(tracks, 'call-center'), 'call_center');
      expect(suggestedTrack(tracks, 'drivers'), 'retail_sales');
      expect(suggestedTrack(tracks, null), 'retail_sales');
      expect(suggestedTrack(const [], 'retail'), '');
      final general = readTracks([
        {'code': 'call_center'},
        {'code': 'general'},
      ]);
      expect(suggestedTrack(general, 'drivers'), 'general');
    });

    test("adds the month's rest and the packs into what is left", () {
      final q = ScreeningQuota.read({
        'enabled': true,
        'monthly_limit': 20,
        'used': 17,
        'pack_balance': 10,
        'packs': {'50': 200000, '10': 50000, 'bad': 1, '5': 0},
      });
      expect(q.packs.map((p) => (p.size, p.priceUzs)), [
        (10, 50000),
        (50, 200000),
      ]);
      expect(q.interviewsLeft, 13);
      // The month is used up: only the pack counts, never a negative rest.
      expect(
        ScreeningQuota.read({
          'monthly_limit': 20,
          'used': 25,
          'pack_balance': 4,
        }).interviewsLeft,
        4,
      );
      // A plan without the feature and no pack: nothing.
      expect(
        ScreeningQuota.read({'monthly_limit': 0, 'used': 0}).interviewsLeft,
        0,
      );
      // No limit (null or -1).
      expect(
        ScreeningQuota.read({'monthly_limit': null}).interviewsLeft,
        isNull,
      );
      expect(ScreeningQuota.read({'monthly_limit': -1}).interviewsLeft, isNull);
      expect(ScreeningQuota.read(null).enabled, isFalse);
      expect(ScreeningQuota.off.interviewsLeft, 0);
    });

    test("reads a vacancy's setting", () {
      expect(JobScreeningConfig.read(<Object>[]), isNull);
      final c = JobScreeningConfig.read([
        {'track_code': 'call_center', 'enabled': true, 'shortlist_size': 3},
      ])!;
      expect(
        (c.trackCode, c.enabled, c.shortlistSize),
        ('call_center', true, 3),
      );
    });

    test("keeps the database's ranking and counts who is where", () {
      final rows = readResults([
        {
          'application_id': 'a1',
          'applicant_id': 'u1',
          'full_name': ' Dilnoza ',
          'status': 'completed',
          'test_score': 88,
          'interview_score': 90,
          'overall': 89,
          'recommendation': 'strong',
          'summary': 'ok',
          'flags': ['evasive'],
          'rank': 1,
          'shortlisted': true,
        },
        {'application_id': 'a2', 'status': 'interview', 'rank': null},
        {'application_id': 'a3', 'status': 'declined'},
        {'application_id': 'a4', 'status': 'expired'},
        {
          'application_id': 'a5',
          'status': 'completed',
          'recommendation': 'great',
        },
      ]);
      expect(rows.map((r) => r.applicationId), ['a1', 'a2', 'a3', 'a4', 'a5']);
      expect(rows[0].fullName, 'Dilnoza');
      expect(rows[0].shortlisted, isTrue);
      expect(rows[0].recommendation, Recommendation.strong);
      expect(rows[1].overall, isNull);
      // An unknown recommendation is no recommendation.
      expect(rows[4].recommendation, isNull);
      expect(resultCounts(rows), (completed: 2, inProgress: 1, notTaken: 2));
    });

    test("reads one candidate's evidence", () {
      final d = ScreeningDetail.read({
        'status': 'completed',
        'lang': 'uz',
        'test': [
          {
            'prompt': 'Qaytim?',
            'options': ['13 000', '12 000'],
            'competency': 'cash_accuracy',
            'correct': 0,
            'answer': 1,
          },
          {
            'prompt': 'x',
            'options': ['a'],
            'correct': 0,
            'answer': null,
          },
        ],
        'test_score': 50,
        'transcript': [
          {'role': 'candidate', 'text': 'Ha'},
        ],
        'scores': {
          'selling': {'score': 4, 'evidence': 'Misol keltirdi'},
          'broken': {'evidence': 'no score'},
        },
        'interview_score': 75,
        'overall': 68,
        'recommendation': 'consider',
        'summary': 'Yaxshi',
        'flags': ['no_interview_quota', 'made_up'],
      })!;
      expect(d.test[0].answer, 1);
      expect(d.test[1].answer, isNull);
      expect(d.scores.map((s) => (s.key, s.score, s.evidence)), [
        ('selling', 4.0, 'Misol keltirdi'),
      ]);
      expect(d.recommendation, Recommendation.consider);
      // Only flags the screens have words for are shown.
      expect(knownFlags(d.flags), ['no_interview_quota']);
      expect(ScreeningDetail.read(null), isNull);
    });

    test('names a refused change', () {
      expect(
        employerErrorOf('entitlement_required'),
        ScreeningEmployerError.locked,
      );
      expect(
        employerErrorOf('ai_screening_disabled'),
        ScreeningEmployerError.disabled,
      );
      expect(
        employerErrorOf('insufficient_funds'),
        ScreeningEmployerError.insufficientFunds,
      );
      expect(employerErrorOf('unknown_track'), ScreeningEmployerError.failed);
    });
  });
}
