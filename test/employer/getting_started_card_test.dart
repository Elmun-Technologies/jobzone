import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/companies/domain/company.dart';
import 'package:jobzone/features/employer/presentation/dashboard/getting_started_card.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

Widget _wrap(Widget child) => MaterialApp(
  theme: AppTheme.light(),
  locale: const Locale('en'),
  supportedLocales: AppLocalizations.supportedLocales,
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  home: Scaffold(body: SingleChildScrollView(child: child)),
);

void main() {
  test('complete only with a logo, an about text and a published job', () {
    const bare = Company(id: 'c', name: 'Acme');
    const full = Company(
      id: 'c',
      name: 'Acme',
      logoUrl: 'https://x/logo.png',
      about: 'We bake bread.',
    );
    expect(GettingStartedCard.isComplete(bare, hasPublished: true), isFalse);
    expect(GettingStartedCard.isComplete(full, hasPublished: false), isFalse);
    expect(GettingStartedCard.isComplete(full, hasPublished: true), isTrue);
    expect(
      GettingStartedCard.isComplete(
        const Company(id: 'c', name: 'A', logoUrl: 'u', about: '   '),
        hasPublished: true,
      ),
      isFalse,
    );
  });

  testWidgets('counts done steps and explains the ones left', (tester) async {
    await tester.pumpWidget(
      _wrap(
        const GettingStartedCard(
          company: Company(id: 'c', name: 'Acme', logoUrl: 'u'),
          hasPublished: false,
        ),
      ),
    );
    expect(find.text('Getting started'), findsOneWidget);
    expect(find.text('2 / 4'), findsOneWidget);
    // Done steps drop their reason; open ones keep it.
    expect(
      find.text(
        'The logo appears on every vacancy card and on the company page.',
      ),
      findsNothing,
    );
    expect(
      find.text(
        'Free. It appears in the app, on the site and in the Telegram channels.',
      ),
      findsOneWidget,
    );
  });
}
