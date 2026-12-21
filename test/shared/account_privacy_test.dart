import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/core/supabase/supabase_providers.dart';
import 'package:jobzone/features/feed/application/for_you_providers.dart';
import 'package:jobzone/features/notifications/application/push_providers.dart';
import 'package:jobzone/features/notifications/data/fcm_push_service.dart';
import 'package:jobzone/features/notifications/data/noop_push_service.dart';
import 'package:jobzone/shared/enums/enums.dart';
import 'package:jobzone/shared/providers/app_flags.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test(
    'logout removes private and legacy values but keeps device settings and SDK storage',
    () async {
      final keep = {
        CacheKeys.locale: 'uz',
        CacheKeys.languageChosen: true,
        CacheKeys.onboardingComplete: true,
        CacheKeys.themeMode: 'dark',
        CacheKeys.hapticsEnabled: false,
        CacheKeys.soundsEnabled: false,
        'other-library-key': true,
      };
      SharedPreferences.setMockInitialValues({
        ...keep,
        CacheKeys.userRole: 'employer',
        CacheKeys.profileSetupComplete: true,
        CacheKeys.userRoleChosen: true,
        CacheKeys.interestSignals: '{}',
        CacheKeys.feedSeen: '[]',
        CacheKeys.bookmarks: <String>['saved'],
        CacheKeys.dismissedJobs: <String>['dismissed'],
        CacheKeys.recentSearches: <String>['legacy'],
        '${CacheKeys.recentSearches}:a': <String>['private search'],
        '${CacheKeys.localArea}.a': 'district',
        '${CacheKeys.localArea}.guest': 'previous guest',
        CacheKeys.homePoint: 'a|41.123456,69.123456',
        '${CacheKeys.userRole}:a': 'employer',
        '${CacheKeys.feedSeen}:a': '[]',
      });
      final prefs = await SharedPreferences.getInstance();
      final purge = purgeInactiveAccountData(prefs, null);
      expect(prefs.getKeys(), keep.keys.toSet());
      await purge;
      await prefs.reload();
      expect(prefs.getKeys(), keep.keys.toSet());
      for (final e in keep.entries) {
        expect(prefs.get(e.key), e.value);
      }
    },
  );

  test(
    'restore keeps only current user keys including their tagged home',
    () async {
      SharedPreferences.setMockInitialValues({
        '${CacheKeys.recentSearches}:a': <String>['saved'],
        '${CacheKeys.recentSearches}:ab': <String>['private'],
        '${CacheKeys.localArea}.a': 'all',
        '${CacheKeys.localArea}.ab': 'other district',
        CacheKeys.homePoint: 'a|41.31,69.28',
        CacheKeys.userRole: 'employer',
      });
      final prefs = await SharedPreferences.getInstance();
      await purgeInactiveAccountData(prefs, 'a');
      expect(prefs.getKeys(), {
        '${CacheKeys.recentSearches}:a',
        '${CacheKeys.localArea}.a',
        CacheKeys.homePoint,
      });
      await purgeInactiveAccountData(prefs, 'ab');
      expect(prefs.getKeys(), isEmpty);
    },
  );

  test(
    'roles and interests are isolated even before the old cache is evicted',
    () async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final active = Provider<String?>((_) => null);
      final c = ProviderContainer(
        overrides: [
          active.overrideWithValue('a'),
          sharedPreferencesProvider.overrideWithValue(prefs),
          currentUserIdProvider.overrideWith((ref) => ref.watch(active)),
        ],
      );
      addTearDown(c.dispose);
      await c.read(appFlagsProvider.notifier).setRole(UserRole.employer);
      await c.read(appFlagsProvider.notifier).setProfileComplete(true);
      c.read(interestsProvider.notifier).record('kitchen', 5);
      expect(c.read(appFlagsProvider).roleChosen, isTrue);
      expect(
        jsonDecode(prefs.getString('${CacheKeys.interestSignals}:a')!),
        contains('kitchen'),
      );
      c.updateOverrides([
        active.overrideWithValue('b'),
        sharedPreferencesProvider.overrideWithValue(prefs),
        currentUserIdProvider.overrideWith((ref) => ref.watch(active)),
      ]);
      expect(c.read(appFlagsProvider).roleChosen, isFalse);
      expect(c.read(appFlagsProvider).profileComplete, isFalse);
      expect(c.read(appFlagsProvider).role, UserRole.jobSeeker);
      expect(c.read(interestsProvider), isEmpty);
    },
  );

  test(
    'push is inactive without an account and old streams close on a switch',
    () async {
      firebaseReady = true;
      addTearDown(() => firebaseReady = false);
      final c = ProviderContainer(
        overrides: [currentUserIdProvider.overrideWithValue(null)],
      );
      addTearDown(c.dispose);
      expect(c.read(pushServiceProvider), isA<NoopPushService>());
      c.updateOverrides([currentUserIdProvider.overrideWithValue('a')]);
      final first = c.read(pushServiceProvider);
      expect(first, isA<FcmPushService>());
      final closed = first.deepLinks.isEmpty;
      c.updateOverrides([currentUserIdProvider.overrideWithValue('b')]);
      expect(c.read(pushServiceProvider), isNot(same(first)));
      expect(await closed, isTrue);
      await first.initialize(); // stale callback cannot request permission
      expect(await first.token(), isNull);
    },
  );
}
