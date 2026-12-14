import 'package:jobzone/features/ai_screening/data/ai_screening_repository.dart';
import 'package:jobzone/features/ai_screening/domain/ai_screening.dart';

/// Screening states for the widget tests and the layout sweeps, read through
/// the same readers the app uses, in the shapes the RPCs answer with (0121,
/// 0125). The wording is long on purpose: the sweeps run at 320 px.

MyScreening fxInvited() => MyScreening.read({
  'status': 'invited',
  'lang': 'uz',
  'job_id': 'mock-1',
  'job_title': 'Katta sotuvchi-kassir (kechki smena)',
  'company_name': 'Korzinka Supermarketlar Tarmogʻi',
  'expires_at': DateTime.now()
      .add(const Duration(hours: 60))
      .toUtc()
      .toIso8601String(),
  'test_minutes': 12,
  'test_size': 8,
  'test': null,
  'transcript': <Object>[],
})!;

MyScreening fxTesting({Duration left = const Duration(minutes: 11)}) =>
    MyScreening.read({
      'status': 'testing',
      'lang': 'uz',
      'job_id': 'mock-1',
      'job_title': 'Katta sotuvchi-kassir (kechki smena)',
      'company_name': 'Korzinka',
      'test_minutes': 12,
      'test_size': 2,
      'test': {
        'deadline': DateTime.now().add(left).toUtc().toIso8601String(),
        'items': [
          {
            'prompt':
                'Xaridor 87 000 soʻmlik mahsulot oldi va 100 000 soʻm berdi. '
                'Qaytim qancha?',
            'options': ['13 000 soʻm', '12 000 soʻm', '23 000 soʻm'],
          },
          {
            'prompt': 'Xaridor narx qimmatligidan norozi. Birinchi qadamingiz?',
            'options': [
              'Uni tinglab, nimadan norozi ekanini aniqlashtiraman',
              'Narx menga bogʻliq emasligini aytaman',
              'Boshqa doʻkonga borishni maslahat beraman',
            ],
          },
        ],
      },
      'transcript': <Object>[],
    })!;

MyScreening fxInterview({List<Map<String, String>>? transcript}) =>
    MyScreening.read({
      'status': 'interview',
      'lang': 'uz',
      'job_id': 'mock-1',
      'job_title': 'Katta sotuvchi-kassir',
      'company_name': 'Korzinka',
      'test_minutes': 12,
      'test_size': 8,
      'test': null,
      'transcript':
          transcript ??
          [
            {
              'role': 'agent',
              'text':
                  'Assalomu alaykum! Oxirgi ish joyingizda norozi mijoz bilan '
                  'boʻlgan bir vaziyatni aytib bering: nima qildingiz?',
            },
            {
              'role': 'candidate',
              'text':
                  'Mijoz muddati oʻtgan mahsulot olganini aytdi. Uzr soʻrab, '
                  'mahsulotni almashtirib berdim va rahbarga xabar qildim.',
            },
            {
              'role': 'agent',
              'text': 'Rahmat. Kassada kamomad chiqsa, qanday yoʻl tutasiz?',
            },
          ],
    })!;

MyScreening fxDone() => MyScreening.read({
  'status': 'scoring',
  'lang': 'uz',
  'job_title': 'Kassir',
  'company_name': 'Korzinka',
  'transcript': <Object>[],
})!;

final fxTracks = readTracks([
  {
    'code': 'retail_sales',
    'category_slugs': ['retail'],
    'name': {
      'uz': 'Sotuvchi / kassir',
      'ru': 'Продавец / кассир',
      'en': 'Sales assistant / cashier',
    },
    'competencies': [
      {
        'key': 'customer_service',
        'name': {'uz': 'Mijozga xizmat', 'ru': 'Обслуживание клиентов'},
        'weight': 2,
      },
      {
        'key': 'selling',
        'name': {'uz': 'Sotish', 'ru': 'Продажи'},
        'weight': 2,
      },
      {
        'key': 'cash_accuracy',
        'name': {'uz': 'Kassada aniqlik', 'ru': 'Точность на кассе'},
        'weight': 1,
      },
    ],
    'test_size': 8,
    'test_minutes': 12,
  },
  {
    'code': 'call_center',
    'category_slugs': ['call-center'],
    'name': {'uz': 'Call-markaz operatori', 'ru': 'Оператор колл-центра'},
    'competencies': [
      {
        'key': 'communication',
        'name': {'uz': 'Muloqot', 'ru': 'Коммуникация'},
        'weight': 2,
      },
    ],
    'test_size': 8,
    'test_minutes': 10,
  },
]);

final fxQuota = ScreeningQuota.read({
  'enabled': true,
  'monthly_limit': 20,
  'used': 7,
  'pack_balance': 10,
  'packs': {'10': 50000, '50': 200000},
});

final fxResults = readResults([
  {
    'application_id': 'app-1',
    'applicant_id': 'u1',
    'full_name': 'Dilnoza Abdurahmonova-Yoʻldosheva',
    'status': 'completed',
    'test_score': 88,
    'interview_score': 90,
    'overall': 89,
    'recommendation': 'strong',
    'summary':
        'Mijoz bilan ishlashda aniq misollar keltirdi, kassa hisobida xato '
        'qilmadi. Sotuv boʻyicha tajribasi kamroq.',
    'flags': <String>[],
    'rank': 1,
    'shortlisted': true,
  },
  {
    'application_id': 'app-2',
    'applicant_id': 'u2',
    'full_name': 'Jasur Karimov',
    'status': 'completed',
    'test_score': 63,
    'interview_score': null,
    'overall': 63,
    'recommendation': 'consider',
    'summary': '',
    'flags': ['no_interview_quota', 'low_engagement'],
    'rank': 2,
    'shortlisted': false,
  },
  {
    'application_id': 'app-3',
    'applicant_id': 'u3',
    'full_name': '',
    'status': 'interview',
  },
  {
    'application_id': 'app-4',
    'applicant_id': 'u4',
    'full_name': 'Malika Tosheva',
    'status': 'declined',
  },
]);

JobScreeningState fxJobState({
  bool configured = true,
  ScreeningQuota? quota,
  List<ScreeningResult>? results,
}) => (
  jobTitle: 'Katta sotuvchi-kassir (kechki smena)',
  categorySlug: 'retail',
  quota: quota ?? fxQuota,
  tracks: fxTracks,
  config: configured
      ? const JobScreeningConfig(
          trackCode: 'retail_sales',
          enabled: true,
          shortlistSize: 5,
        )
      : null,
  results: results ?? (configured ? fxResults : const []),
);

ScreeningDetail fxDetail() => ScreeningDetail.read({
  'status': 'completed',
  'lang': 'uz',
  'test': [
    {
      'prompt':
          'Xaridor 87 000 soʻmlik mahsulot oldi va 100 000 soʻm berdi. '
          'Qaytim qancha?',
      'options': ['13 000 soʻm', '12 000 soʻm', '23 000 soʻm'],
      'competency': 'cash_accuracy',
      'correct': 0,
      'answer': 1,
    },
    {
      'prompt': 'Xaridor narx qimmatligidan norozi. Birinchi qadamingiz?',
      'options': [
        'Uni tinglab, nimadan norozi ekanini aniqlashtiraman',
        'Narx menga bogʻliq emasligini aytaman',
      ],
      'competency': 'customer_service',
      'correct': 0,
      'answer': 0,
    },
    {
      'prompt': 'Smena oxirida kassani qanday topshirasiz?',
      'options': ['Sanab, dalolatnoma bilan', 'Sanamasdan'],
      'competency': 'cash_accuracy',
      'correct': 0,
      'answer': null,
    },
  ],
  'test_score': 50,
  'transcript': [
    {
      'role': 'agent',
      'text': 'Norozi mijoz bilan boʻlgan vaziyatni aytib bering.',
    },
    {
      'role': 'candidate',
      'text': 'Uzr soʻrab, mahsulotni almashtirib berdim va rahbarga aytdim.',
    },
  ],
  'scores': {
    'selling': {'score': 3, 'evidence': 'Qoʻshimcha mahsulot taklif qilmadi.'},
    'cash_accuracy': {
      'score': 4,
      'evidence': 'Kamomadni darhol aytishini aytdi.',
    },
    'customer_service': {
      'score': 5,
      'evidence': 'Aniq misol: mahsulotni almashtirib, uzr soʻradi.',
    },
  },
  'interview_score': 80,
  'overall': 71,
  'recommendation': 'consider',
  'summary': 'Mijoz bilan ishlashi kuchli, sotuv koʻnikmasi oʻrtacha.',
  'flags': ['low_engagement'],
})!;
