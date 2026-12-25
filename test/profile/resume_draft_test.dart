import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/profile/domain/resume_draft.dart';

ResumeDraft _stored() => ResumeDraft.fromRows(
  profile: const {
    'full_name': 'Sardor Aliyev',
    'headline': 'Haydovchi',
    'bio': 'Eski matn',
    'phone': '+998901112233',
    'desired_region': 'Toshkent shahri',
    'city': 'Chilonzor',
    'desired_pay_min': 500,
    'desired_pay_currency': 'USD',
    'languages': {'uz': 'native'},
  },
  experiences: const [
    {
      'id': 'e1',
      'title': 'Haydovchi',
      'company_name': 'Korzinka',
      'start_date': '2021-03-01',
      'end_date': null,
      'is_current': true,
    },
  ],
  certifications: const [
    {
      'id': 'c1',
      'name': 'B, C toifa',
      'issued_date': '2020-01-01',
      'expiry_date': '2030-05-14',
    },
  ],
  skills: const ['Isuzu haydash'],
);

Map<String, dynamic> _answer() => {
  'available': true,
  'question': 'Qancha yuk tashigansiz?',
  'options': ['5 tonnagacha', '', 7, '10 tonna'],
  'done': false,
  'draft': {
    'positions': ['Yuk mashinasi haydovchisi'],
    'experienceLevel': '3_5',
    'summary': 'Shahar ichida yuk tashiyman.',
    'skills': ['Isuzu haydash', 'Marshrut tuzish'],
    'experiences': [
      {
        'title': 'Haydovchi',
        'companyName': 'Korzinka',
        'description': '• Kuniga 12 ta nuqta',
        'startYear': 2021,
        'startMonth': 3,
        'current': true,
      },
      {'title': 'Kuryer', 'startYear': 2019, 'endYear': 2020},
    ],
    'educations': <Object>[],
    'certificates': [
      {'name': 'B, C toifa', 'issuedYear': 2020},
    ],
    'languages': {'uz': 'native', 'ru': 'b1_b2'},
    'expectedSalary': 7000000,
  },
};

void main() {
  test('the agent never gets a name, a phone or a place', () {
    final sent = '${_stored().toAgent()}';
    expect(sent, contains('Korzinka'));
    for (final secret in ['Sardor', '99890', 'Chilonzor', 'Toshkent']) {
      expect(sent, isNot(contains(secret)));
    }
    // A pay in dollars is the form's business.
    expect(_stored().toAgent()['expectedSalary'], isNull);
  });

  test('an answer keeps ids and what the agent does not handle', () {
    final reply = AgentReply.read(_stored(), _answer());
    expect(reply.question, 'Qancha yuk tashigansiz?');
    expect(reply.options, ['5 tonnagacha', '10 tonna']);

    final saved = reply.draft.toPayload();
    expect(saved['full_name'], 'Sardor Aliyev');
    expect(saved['phone'], '+998901112233');
    expect(saved['desired_region'], 'Toshkent shahri');
    expect(saved['city'], 'Chilonzor');
    expect(saved['desired_pay_min'], 500);
    expect(saved['desired_pay_currency'], 'USD');
    expect(saved['summary_ai_generated'], isTrue);
    expect(saved['positions'], ['Yuk mashinasi haydovchisi']);

    final work = saved['experiences'] as List;
    expect(work.first, {
      'id': 'e1',
      'title': 'Haydovchi',
      'company_name': 'Korzinka',
      'description': '• Kuniga 12 ta nuqta',
      'start_date': '2021-03-01',
      'end_date': null,
      'is_current': true,
    });
    expect((work.last as Map)['id'], isNull);
    expect((work.last as Map)['end_date'], '2020-01-01');
    expect((saved['certifications'] as List).single, {
      'id': 'c1',
      'name': 'B, C toifa',
      'issuer': null,
      'issued_date': '2020-01-01',
      'expiry_date': '2030-05-14',
    });
  });

  test('a refusal says why', () {
    ResumeAgentError why(Map<String, dynamic> data) {
      try {
        AgentReply.read(const ResumeDraft(), data);
      } on ResumeAgentException catch (e) {
        return e.error;
      }
      fail('expected a refusal');
    }

    expect(
      why({'available': false, 'reason': 'limit'}),
      ResumeAgentError.limit,
    );
    expect(why({'available': false}), ResumeAgentError.failed);
    expect(why({'available': true}), ResumeAgentError.failed);
  });

  test('a name from the file fills only an empty one', () {
    final named = {..._answer(), 'fullName': 'S. Aliyev'};
    expect(AgentReply.read(_stored(), named).draft.fullName, 'Sardor Aliyev');
    expect(
      AgentReply.read(const ResumeDraft(), named).draft.fullName,
      'S. Aliyev',
    );
  });
}
