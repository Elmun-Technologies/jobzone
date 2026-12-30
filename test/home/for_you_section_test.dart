import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/feed/application/for_you_providers.dart';
import 'package:jobzone/features/home/presentation/home_page.dart';
import 'package:jobzone/features/home/presentation/widgets/for_you_section.dart';
import 'package:jobzone/features/jobs/application/dismissed_controller.dart';
import 'package:jobzone/features/jobs/application/jobs_providers.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/presentation/widgets/job_card.dart';
import 'package:jobzone/features/search/presentation/category_results_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

List<Job> _jobs(String prefix) => [
  for (var i = 0; i < 3; i++)
    Job(
      id: '$prefix$i',
      title: 'Job $prefix$i',
      companyId: 'company-$i',
      companyName: 'Shop $i',
      categoryName: 'Retail',
    ),
];

void main() {
  testWidgets(
    'Other suggestions refreshes only the draw and keeps cards while loading',
    (tester) async {
      tester.view.physicalSize = const Size(360, 550);
      tester.view.devicePixelRatio = 1;
      tester.binding.platformDispatcher.accessibilityFeaturesTestValue =
          const FakeAccessibilityFeatures(disableAnimations: true);
      addTearDown(tester.view.reset);
      addTearDown(
        tester.platformDispatcher.clearAccessibilityFeaturesTestValue,
      );
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      // The map comes first on Home: a taller screen keeps the section built.
      tester.view.physicalSize = const Size(800, 1600);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      var fetches = 0;
      var recentFetches = 0;
      final pending = Completer<List<Job>>();
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            sharedPreferencesProvider.overrideWithValue(prefs),
            recentJobsProvider.overrideWith((ref) async {
              recentFetches++;
              return _jobs('recent');
            }),
            forYouPoolProvider.overrideWith((ref) async {
              fetches++;
              return fetches == 1 ? _jobs('a') : pending.future;
            }),
            recommendedJobsProvider.overrideWith((ref) async => const <Job>[]),
            categoryCountsProvider.overrideWith(
              (ref) async => [(name: 'Retail', count: 3, emoji: '')],
            ),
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
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      final section = find.byType(ForYouSection);
      final scope = ProviderScope.containerOf(tester.element(section));
      final motion = find
          .descendant(of: section, matching: find.byType(AnimatedSwitcher))
          .first;
      expect(tester.widget<AnimatedSwitcher>(motion).duration, Duration.zero);
      expect(find.text('More jobs in Retail'), findsOneWidget);
      expect(find.text('Job a0'), findsOneWidget);
      await tester.tap(find.text('Other suggestions'));
      await tester.pump();
      expect(fetches, 2);
      expect(find.text('Finding jobs…'), findsOneWidget);
      expect(find.text('Job a0'), findsOneWidget);
      pending.complete(_jobs('b'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      expect(find.text('Job a0'), findsNothing);
      expect(find.text('Job b0'), findsOneWidget);
      expect(recentFetches, 1);
      expect(scope.read(feedSeedProvider), 2);
      final cards = find.descendant(
        of: section,
        matching: find.byType(JobCardCarousel),
      );
      List<String> ids() =>
          tester.widget<JobCardCarousel>(cards).jobs.map((j) => j.id).toList();
      final original = ids();
      await scope
          .read(dismissedControllerProvider.notifier)
          .toggle(original.first);
      await tester.pump();
      expect(ids(), original.skip(1).toList());
      expect(fetches, 2);
    },
  );
}
