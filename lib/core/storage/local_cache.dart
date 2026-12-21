import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The loaded [SharedPreferences] instance. Overridden in `bootstrap.dart`
/// once the async load completes, so the rest of the app can read it
/// synchronously.
final sharedPreferencesProvider = Provider<SharedPreferences>(
  (ref) => throw UnimplementedError(
    'sharedPreferencesProvider must be overridden in bootstrap()',
  ),
);

/// Keys used for primitive local persistence (locale, theme, onboarding flag).
abstract final class CacheKeys {
  /// User-specific data is read only under the active identity. Unqualified
  /// keys remain usable in tests and the local, unauthenticated demo.
  static String forUser(String key, String? uid) =>
      uid == null ? key : '$key:$uid';

  static const String locale = 'pref_locale';
  static const String themeMode = 'pref_theme_mode';
  static const String onboardingComplete = 'pref_onboarding_complete';
  static const String languageChosen = 'pref_language_chosen';
  static const String profileSetupComplete = 'pref_profile_setup_complete';
  static const String userRole = 'pref_user_role';
  static const String userRoleChosen = 'pref_user_role_chosen';
  static const String bookmarks = 'pref_bookmarks';
  static const String dismissedJobs = 'pref_dismissed_jobs';
  static const String recentSearches = 'pref_recent_searches';
  static const String localArea = 'pref_local_area';
  static const String homePoint = 'pref_home_point';
  static const String interestSignals = 'pref_interest_signals';
  static const String feedVisits = 'pref_feed_visits';
  static const String feedSeen = 'pref_feed_seen';
  static const String soundsEnabled = 'pref_sounds_enabled';
  static const String hapticsEnabled = 'pref_haptics_enabled';
}

/// Forget only app-owned private data, including pre-account legacy keys.
/// Never call clear(): Supabase owns its auth storage and device preferences
/// (language, appearance, accessibility, first launch) must survive sign-out.
///
/// SharedPreferences.remove evicts synchronously before writing to disk.
/// Start all removals before yielding so switching accounts cannot load stale
/// values. A failed platform write can be retried on the next cold start.
Future<void> purgeInactiveAccountData(
  SharedPreferences prefs,
  String? uid,
) async {
  const scopedKeys = {
    CacheKeys.profileSetupComplete,
    CacheKeys.userRole,
    CacheKeys.userRoleChosen,
    CacheKeys.interestSignals,
    CacheKeys.feedSeen,
    CacheKeys.recentSearches,
    CacheKeys.bookmarks,
    CacheKeys.dismissedJobs,
  };

  bool obsolete(String key) {
    if (key == CacheKeys.homePoint) {
      final point = prefs.get(key);
      return uid == null || point is! String || !point.startsWith('$uid|');
    }
    if (key == CacheKeys.localArea ||
        key.startsWith('${CacheKeys.localArea}.')) {
      return uid == null || key != '${CacheKeys.localArea}.$uid';
    }
    for (final base in scopedKeys) {
      if (key == base) return true;
      if (key.startsWith('$base:')) {
        return uid == null || key != CacheKeys.forUser(base, uid);
      }
    }
    return false;
  }

  final keys = prefs.getKeys().where(obsolete).toList();
  await Future.wait(
    keys.map((key) async {
      try {
        await prefs.remove(key);
      } catch (_) {
        // A failing key must not interrupt other removals or prevent sign-out.
      }
    }),
  );
}
