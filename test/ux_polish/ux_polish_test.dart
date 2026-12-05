import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/account/presentation/help_center_page.dart';
import 'package:jobzone/features/profile/domain/profile_completion.dart';
import 'package:jobzone/features/profile/domain/user_profile.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

void main() {
  Widget wrap(Widget child) => MaterialApp(
    theme: AppTheme.light(),
    locale: const Locale('en'),
    supportedLocales: AppLocalizations.supportedLocales,
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    home: child,
  );

  test('ProfileCompletion shares 8-item denominator and live overrides', () {
    expect(ProfileCompletion.total, 8);
    expect(ProfileCompletion.filled(null), 0);
    expect(ProfileCompletion.ratio(null), 0);

    const partial = UserProfile(
      fullName: 'Aziz Karimov',
      bio: 'Driver',
      phone: '+998901234567',
      email: 'aziz@example.com',
      city: 'Tashkent',
    );
    expect(ProfileCompletion.filled(partial), 5);
    expect(
      ProfileCompletion.filled(
        partial,
        hasExperiences: true,
        hasEducations: true,
        hasSkills: true,
      ),
      8,
    );
  });

  testWidgets('JzTopBar shows back button only when Navigator canPop', (
    tester,
  ) async {
    await tester.pumpWidget(
      wrap(
        Builder(
          builder: (ctx) => Scaffold(
            body: Column(
              children: [
                const JzTopBar(title: 'Root'),
                ElevatedButton(
                  onPressed: () => Navigator.of(ctx).push(
                    MaterialPageRoute<void>(
                      builder: (_) =>
                          const Scaffold(body: JzTopBar(title: 'Child')),
                    ),
                  ),
                  child: const Text('Push'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.arrow_back_rounded), findsNothing);

    await tester.tap(find.text('Push'));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.arrow_back_rounded), findsOneWidget);
  });

  testWidgets('HelpCenterPage filters FAQs by category and query', (
    tester,
  ) async {
    await tester.pumpWidget(wrap(const HelpCenterPage()));
    await tester.pumpAndSettle();

    expect(find.text('How do I apply for a job?'), findsOneWidget);
    expect(find.text('How do I edit my profile?'), findsOneWidget);

    await tester.tap(find.text('Account'));
    await tester.pumpAndSettle();
    expect(find.text('How do I apply for a job?'), findsNothing);
    expect(find.text('How do I edit my profile?'), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'zzz-no-match');
    await tester.pumpAndSettle();
    expect(find.text('No results'), findsOneWidget);
  });
}
