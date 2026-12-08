import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/profile/presentation/widgets/become_employer_sheet.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

Widget _app() {
  final router = GoRouter(
    routes: [
      GoRoute(
        path: '/',
        builder: (c, s) => Scaffold(
          body: Builder(
            builder: (c) => TextButton(
              onPressed: () => showBecomeEmployerSheet(c),
              child: const Text('open'),
            ),
          ),
        ),
      ),
      GoRoute(
        path: Routes.employerOnboard,
        builder: (c, s) => const Scaffold(body: Text('create-company')),
      ),
    ],
  );
  return MaterialApp.router(
    theme: AppTheme.light(),
    locale: const Locale('en'),
    supportedLocales: AppLocalizations.supportedLocales,
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    routerConfig: router,
  );
}

void main() {
  testWidgets('explains the switch, then opens create-company', (tester) async {
    await tester.pumpWidget(_app());
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();

    expect(find.text('Switch to an employer account'), findsOneWidget);
    // The sheet says plainly that the seeker side closes and can't be undone.
    expect(find.textContaining("can't be undone"), findsOneWidget);

    await tester.tap(find.text('Create a company'));
    await tester.pumpAndSettle();
    expect(find.text('create-company'), findsOneWidget);
  });

  testWidgets('cancel changes nothing', (tester) async {
    await tester.pumpWidget(_app());
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(find.text('create-company'), findsNothing);
    expect(find.text('open'), findsOneWidget);
  });
}
