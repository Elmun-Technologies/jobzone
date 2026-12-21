import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/storage/local_cache.dart';
import '../../core/supabase/supabase_providers.dart';
import '../enums/enums.dart';

/// App-wide onboarding flags that gate navigation, persisted in
/// SharedPreferences. The router watches this (plus auth state) to redirect.
class AppFlags {
  const AppFlags({
    required this.onboardingSeen,
    required this.languageChosen,
    required this.profileComplete,
    this.role = UserRole.jobSeeker,
    this.roleChosen = false,
  });

  final bool onboardingSeen;

  /// Whether the user has picked a language on the first-run picker (the hop
  /// after onboarding). Device-wide, so it survives sign-out like
  /// [onboardingSeen] — you only choose your language once.
  final bool languageChosen;

  final bool profileComplete;

  /// Which experience the user gets. Read synchronously by the router redirect,
  /// so it lives here (locally persisted) rather than only on `profiles.role` —
  /// offline/dev mode has no session to read a role from.
  final UserRole role;

  /// Whether the user has explicitly picked a role (vs the [role] default). New
  /// accounts must choose at registration before proceeding (incl. Google).
  final bool roleChosen;

  AppFlags copyWith({
    bool? onboardingSeen,
    bool? languageChosen,
    bool? profileComplete,
    UserRole? role,
    bool? roleChosen,
  }) => AppFlags(
    onboardingSeen: onboardingSeen ?? this.onboardingSeen,
    languageChosen: languageChosen ?? this.languageChosen,
    profileComplete: profileComplete ?? this.profileComplete,
    role: role ?? this.role,
    roleChosen: roleChosen ?? this.roleChosen,
  );
}

class AppFlagsController extends Notifier<AppFlags> {
  String? _uid;
  String _key(String key) => CacheKeys.forUser(key, _uid);

  @override
  AppFlags build() {
    _uid = ref.watch(currentUserIdProvider);
    final prefs = ref.read(sharedPreferencesProvider);
    return AppFlags(
      onboardingSeen: prefs.getBool(CacheKeys.onboardingComplete) ?? false,
      languageChosen: prefs.getBool(CacheKeys.languageChosen) ?? false,
      profileComplete:
          prefs.getBool(_key(CacheKeys.profileSetupComplete)) ?? false,
      role:
          UserRole.fromWire(prefs.getString(_key(CacheKeys.userRole))) ??
          UserRole.jobSeeker,
      roleChosen: prefs.getBool(_key(CacheKeys.userRoleChosen)) ?? false,
    );
  }

  Future<void> markOnboardingSeen() async {
    await ref
        .read(sharedPreferencesProvider)
        .setBool(CacheKeys.onboardingComplete, true);
    state = state.copyWith(onboardingSeen: true);
  }

  Future<void> markLanguageChosen() async {
    await ref
        .read(sharedPreferencesProvider)
        .setBool(CacheKeys.languageChosen, true);
    state = state.copyWith(languageChosen: true);
  }

  Future<void> setProfileComplete(bool value) async {
    final scope = ref;
    await scope
        .read(sharedPreferencesProvider)
        .setBool(_key(CacheKeys.profileSetupComplete), value);
    if (scope.mounted) state = state.copyWith(profileComplete: value);
  }

  Future<void> setRole(UserRole role) async {
    final scope = ref;
    final prefs = scope.read(sharedPreferencesProvider);
    await Future.wait([
      prefs.setString(_key(CacheKeys.userRole), role.wire),
      prefs.setBool(_key(CacheKeys.userRoleChosen), true),
    ]);
    if (scope.mounted) state = state.copyWith(role: role, roleChosen: true);
  }

  /// Offline/dev has no auth change event to trigger the app-wide purge.
  Future<void> reset() {
    final purge = purgeInactiveAccountData(
      ref.read(sharedPreferencesProvider),
      null,
    );
    state = state.copyWith(
      profileComplete: false,
      role: UserRole.jobSeeker,
      roleChosen: false,
    );
    return purge;
  }
}

final appFlagsProvider = NotifierProvider<AppFlagsController, AppFlags>(
  AppFlagsController.new,
);

/// Convenience read alias for the current account role. Lets feature code
/// depend on the role without reaching into [AppFlags].
final currentUserRoleProvider = Provider<UserRole>(
  (ref) => ref.watch(appFlagsProvider).role,
);
