import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:jobzone/app/app.dart';
import 'package:jobzone/app/router/app_router.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/features/jobs/application/jobs_providers.dart';
import 'package:jobzone/features/jobs/data/mock_jobs.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/presentation/widgets/job_source_actions.dart';

/// Imported vacancies can only expose direct employer contacts.
void main() {
  final imported = mockJobs.first.copyWith(
    id: 'imported-1',
    sourceName: 'Ish Toshkent',
    sourceUrl: 'https://t.me/ish_toshkent/41',
    sourceContact: '@hr_korzinka',
  );

  const noContact = Job(
    id: 'imported-1',
    title: 'Kassir',
    companyId: 'c-acme',
    companyName: 'Korzinka',
    sourceUrl: 'https://t.me/ish_toshkent/41',
  );

  Future<GoRouter> boot(WidgetTester tester, {Job? job}) async {
    SharedPreferences.setMockInitialValues({CacheKeys.locale: 'uz'});
    final prefs = await SharedPreferences.getInstance();
    final container = ProviderContainer(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
        jobByIdProvider(
          'imported-1',
        ).overrideWith((ref) async => job ?? imported),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const YollaApp()),
    );
    await tester.pump(const Duration(milliseconds: 100));
    return container.read(goRouterProvider);
  }

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
  }

  void noOriginalLinkOrApply() {
    expect(find.text('Ariza topshirish', skipOffstage: false), findsNothing);
    expect(
      find.text('Eʼlonni manbada ochish', skipOffstage: false),
      findsNothing,
    );
    expect(
      find.textContaining('https://t.me/ish_toshkent/41', skipOffstage: false),
      findsNothing,
    );
  }

  testWidgets('details offer one direct Telegram contact', (tester) async {
    final router = await boot(tester);
    router.go('/jobs/imported-1');
    await settle(tester);

    expect(find.text('Telegramda yozish'), findsOneWidget);
    final button = tester.widget<EmployerTelegramButton>(
      find.byType(EmployerTelegramButton),
    );
    expect(button.contact.toString(), 'https://t.me/hr_korzinka');
    noOriginalLinkOrApply();
    expect(
      find.textContaining('Ish Toshkent', skipOffstage: false),
      findsNothing,
    );
    expect(find.byType(JobNoContactNote, skipOffstage: false), findsNothing);
  });

  testWidgets('no contact leaves no sticky bar or original post fallback', (
    tester,
  ) async {
    final router = await boot(tester, job: noContact);
    router.go('/jobs/imported-1');
    await settle(tester);
    noOriginalLinkOrApply();
    expect(find.byType(EmployerTelegramButton), findsNothing);
    expect(find.byType(JobNoContactNote, skipOffstage: false), findsOneWidget);
    expect(
      tester.getBottomLeft(find.byType(NestedScrollView)).dy,
      tester.view.physicalSize.height / tester.view.devicePixelRatio,
    );
  });

  testWidgets('an invalid Telegram handle still shows the public phone', (
    tester,
  ) async {
    const phone = '+998901112233';
    final router = await boot(
      tester,
      job: noContact.copyWith(
        sourceContact: 'https://t.me/ish_toshkent/41',
        contactPhone: phone,
        showPhoneOnListing: true,
      ),
    );
    router.go('/jobs/imported-1');
    await settle(tester);
    noOriginalLinkOrApply();
    expect(find.byType(EmployerTelegramButton), findsNothing);
    expect(find.text(phone, skipOffstage: false), findsOneWidget);
    // The number is also the button at the bottom, without any scrolling.
    final call = tester.widget<EmployerCallButton>(
      find.byType(EmployerCallButton),
    );
    expect(call.phone.toString(), 'tel:+998901112233');
    expect(find.text('+998 90 111 22 33'), findsOneWidget);
  });

  testWidgets('a phone and a Telegram handle are both offered, call first', (
    tester,
  ) async {
    final router = await boot(
      tester,
      job: imported.copyWith(
        contactPhone: '+998901112233',
        showPhoneOnListing: true,
      ),
    );
    router.go('/jobs/imported-1');
    await settle(tester);
    noOriginalLinkOrApply();
    expect(
      tester.getTopLeft(find.byType(EmployerCallButton)).dy,
      lessThan(tester.getTopLeft(find.byType(EmployerTelegramButton)).dy),
    );
  });

  testWidgets('a phone kept off the listing makes no call button', (
    tester,
  ) async {
    final router = await boot(
      tester,
      job: imported.copyWith(
        contactPhone: '+998901112233',
        showPhoneOnListing: false,
      ),
    );
    router.go('/jobs/imported-1');
    await settle(tester);
    expect(find.byType(EmployerCallButton), findsNothing);
    expect(find.byType(EmployerTelegramButton), findsOneWidget);
  });

  testWidgets('native listings retain the normal apply action', (tester) async {
    final router = await boot(
      tester,
      job: mockJobs.first.copyWith(id: 'imported-1'),
    );
    router.go('/jobs/imported-1');
    await settle(tester);
    expect(find.text('Ariza topshirish'), findsOneWidget);
    expect(find.byType(EmployerTelegramButton), findsNothing);
  });

  testWidgets('apply route leads back to the vacancy, not to a form', (tester) async {
    final router = await boot(tester);
    router.go('/jobs/imported-1/apply');
    await settle(tester);

    expect(find.text('Ish tafsilotlari'), findsOneWidget);
    expect(find.textContaining('Ish Toshkent'), findsNothing);
    expect(find.byType(TextField), findsNothing);
    noOriginalLinkOrApply();
  });
}
