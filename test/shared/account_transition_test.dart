import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobzone/app/app.dart';
import 'package:jobzone/app/router/app_router.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/core/supabase/supabase_providers.dart';
import 'package:jobzone/features/geo/application/local_area_controller.dart';
import 'package:jobzone/shared/providers/app_flags.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets(
    'the app root purges on identity changes without a logout button',
    (tester) async {
      SharedPreferences.setMockInitialValues({
        CacheKeys.homePoint: 'a|41.123456,69.123456',
        '${CacheKeys.recentSearches}:a': <String>['private'],
        '${CacheKeys.localArea}.a': 'all',
        '${CacheKeys.profileSetupComplete}:a': true,
        CacheKeys.languageChosen: true,
      });
      final prefs = await SharedPreferences.getInstance();
      final router = GoRouter(
        routes: [GoRoute(path: '/', builder: (_, _) => const SizedBox())],
      );
      addTearDown(router.dispose);
      List<Override> overrides(String? uid) => [
        currentUserIdProvider.overrideWithValue(uid),
        sharedPreferencesProvider.overrideWithValue(prefs),
        goRouterProvider.overrideWithValue(router),
        localAreaLifecycleProvider.overrideWith((_) {}),
      ];
      final c = ProviderContainer(overrides: overrides('a'));
      addTearDown(c.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(container: c, child: const YollaApp()),
      );
      await tester.pump();
      expect(c.read(appFlagsProvider).profileComplete, isTrue);
      expect(prefs.containsKey(CacheKeys.homePoint), isTrue);

      c.updateOverrides(overrides('b'));
      await tester.pump();
      expect(c.read(appFlagsProvider).profileComplete, isFalse);
      expect(prefs.getKeys(), {CacheKeys.languageChosen});

      await prefs.setString('${CacheKeys.localArea}.b', 'all');
      await c.read(appFlagsProvider.notifier).setProfileComplete(true);
      c.updateOverrides(overrides(null));
      await tester.pump();
      expect(c.read(appFlagsProvider).profileComplete, isFalse);
      expect(prefs.getKeys(), {CacheKeys.languageChosen});
      expect(tester.takeException(), isNull);
    },
  );
}
