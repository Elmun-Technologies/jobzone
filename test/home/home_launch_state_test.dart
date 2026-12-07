import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/feed/application/for_you_providers.dart';
import 'package:jobzone/features/home/presentation/home_page.dart';
import 'package:jobzone/features/jobs/application/jobs_providers.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/search/presentation/category_results_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

void main() {
  testWidgets('an empty market shows one launch card, not empty sections', (
    tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          recentJobsProvider.overrideWith((ref) async => const <Job>[]),
          forYouPoolProvider.overrideWith((ref) async => const <Job>[]),
          forYouJobsProvider.overrideWith((ref) async => const <Job>[]),
          categoryCountsProvider.overrideWith((ref) async => const []),
        ],
        child: MaterialApp(
          theme: AppTheme.light(),
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: const HomePage(),
        ),
      ),
    );
    await tester.pump(const Duration(seconds: 1));

    expect(find.text('Vacancies are on their way'), findsOneWidget);
    expect(find.text('Fill in my profile'), findsOneWidget);
    // The sections that would only say "nothing here" are gone.
    expect(find.text('No jobs yet'), findsNothing);
    expect(find.text('Recent Jobs'), findsNothing);
  });
}
