import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/ai_screening/data/ai_screening_repository.dart';
import 'package:jobzone/features/ai_screening/domain/ai_screening.dart';
import 'package:jobzone/features/applications/presentation/my_applications_page.dart';
import 'package:jobzone/features/employer/presentation/applicants/job_applicants_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

import 'screening_fixtures.dart';

/// How a candidate and an employer reach the screening from the lists they
/// already use. Offline, the applications list holds one seeded application
/// (`local-seed-1`, in the Invitations tab).
Widget _frame(Widget home) => MaterialApp(
  theme: AppTheme.light(),
  locale: const Locale('en'),
  supportedLocales: AppLocalizations.supportedLocales,
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  home: home,
);

Widget _applications(ScreeningStatus? status) => ProviderScope(
  overrides: [
    myScreeningsProvider.overrideWith((ref) async => {'local-seed-1': ?status}),
  ],
  child: _frame(const MyApplicationsPage()),
);

Widget _applicants(ScreeningQuota quota) => ProviderScope(
  overrides: [screeningQuotaProvider.overrideWith((ref) async => quota)],
  child: _frame(const JobApplicantsPage(jobId: 'mock-1')),
);

void main() {
  Future<void> openInvitations(
    WidgetTester tester,
    ScreeningStatus? status,
  ) async {
    await tester.pumpWidget(_applications(status));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(Tab).at(1));
    await tester.pumpAndSettle();
  }

  testWidgets('an application waiting on the candidate says so on its card', (
    tester,
  ) async {
    await openInvitations(tester, ScreeningStatus.invited);
    expect(find.text('Take the screening'), findsOneWidget);
    expect(
      find.text('The employer asks for a short test and interview'),
      findsOneWidget,
    );
  });

  testWidgets('a started interview still asks the candidate to go on', (
    tester,
  ) async {
    await openInvitations(tester, ScreeningStatus.interview);
    expect(find.text('Take the screening'), findsOneWidget);
  });

  testWidgets('once the step is the agent’s or over, the card is plain', (
    tester,
  ) async {
    await openInvitations(tester, ScreeningStatus.scoring);
    expect(find.text('Take the screening'), findsNothing);
    await openInvitations(tester, ScreeningStatus.declined);
    expect(find.text('Take the screening'), findsNothing);
    await openInvitations(tester, null);
    expect(find.text('Take the screening'), findsNothing);
  });

  testWidgets('the applicants page offers AI screening while it is on', (
    tester,
  ) async {
    await tester.pumpWidget(_applicants(fxQuota));
    await tester.pumpAndSettle();
    expect(find.text('AI screening'), findsOneWidget);
    expect(find.text('Test and interview results, ranking'), findsOneWidget);
  });

  testWidgets('with the service off the applicants page has no entry', (
    tester,
  ) async {
    await tester.pumpWidget(_applicants(ScreeningQuota.off));
    await tester.pumpAndSettle();
    expect(find.text('AI screening'), findsNothing);
  });
}
