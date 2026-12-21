import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/config/env.dart';
import '../../core/supabase/supabase_providers.dart';
import '../../shared/enums/enums.dart';
import '../../shared/providers/app_flags.dart';
import 'routes.dart';

/// Pure redirect decision for the router. Kept side-effect free so it can be
/// unit-tested as a truth table.
///
/// Order: language → onboarding slides → authentication → profile/preferences
/// setup → app.
/// After setup, [role] keeps each account type in its own area: job seekers in
/// the bottom-nav shell, employers in the `/employer` (Yolla Business) shell.
/// When Supabase isn't configured we skip gating entirely so the app still
/// boots to the shell (offline / dev mode), and [role] defaults to
/// [UserRole.jobSeeker] so existing seeker behavior is unchanged.
String? resolveRedirect({
  required bool hasSupabase,
  required bool signedIn,
  required bool onboardingSeen,
  required bool profileComplete,
  required String location,
  UserRole role = UserRole.jobSeeker,
  bool roleChosen = false,
  // Defaults true so existing flows/tests (which predate the first-run picker)
  // are unaffected; the live binding passes the real flag.
  bool languageChosen = true,
}) {
  if (!hasSupabase) return null;
  if (location == Routes.splash) return null; // splash performs the first hop

  final isEmployer = role == UserRole.employer;
  // Password reset rides a recovery session (signed-in), so it must stay
  // reachable even when onboarded — don't treat it as an auth screen to bounce.
  final inAuth =
      (location == Routes.welcome || location.startsWith('/auth')) &&
      location != Routes.newPassword;
  final inOnboarding = location == Routes.onboarding;
  final inChooseLanguage = location == Routes.chooseLanguage;
  final inEmployerArea = location.startsWith('/employer');
  // Chat + calls (`/chat/:id/call/...`) are shared by both roles — employers
  // message candidates from there too.
  final inShared = location.startsWith(Routes.chat);
  // The role-agnostic slice of /account/* — delete-account (App Store
  // 5.1.1(v) requires this be reachable in-app for any account-creating
  // role), notifications, password, language, help, privacy. Deliberately
  // NOT the seeker-only rest of /account/* (résumé, applications, seeking
  // status, saved searches, subscriptions) — an employer has no business
  // reaching those. EmployerShell has no tab that leads here; CompanyManagePage
  // pushes Routes.accountSettings directly.
  final inAccountSettings = const {
    Routes.accountSettings,
    Routes.accountNotificationSettings,
    Routes.accountLanguage,
    Routes.accountPassword,
    Routes.accountHelp,
    Routes.accountPrivacy,
    Routes.telegramChannels,
  }.contains(location);

  // The allowed "setup" zone differs by role: seekers run the preference +
  // permission chain; employers complete their profile then create a company.
  // The role-choice screen is allowed for both (it precedes complete-profile).
  final inSetup =
      location == Routes.chooseRole ||
      location == Routes.completeProfile ||
      (isEmployer
          ? location == Routes.employerOnboard
          : (location.startsWith('/setup') ||
                location.startsWith('/permissions')));

  // Language first: the picker is the one screen that must be readable before
  // the user has told us anything, and choosing here means the onboarding
  // slides that follow are already in their language.
  if (!languageChosen) {
    return inChooseLanguage ? null : Routes.chooseLanguage;
  }
  if (!onboardingSeen) return inOnboarding ? null : Routes.onboarding;
  if (!signedIn) return inAuth ? null : Routes.signIn;
  // Password reset rides a recovery session whose profile may look incomplete
  // (e.g. straight after a sign-out). Let the new-password screen through the
  // setup gate too, or the reset is unreachable — it bounces to role-choice.
  if (!profileComplete && location != Routes.newPassword) {
    // New accounts must pick a role first. The guard enforces this (not just
    // per-screen navigation) so Google OAuth — which has no explicit
    // post-signup hop — also lands on the role-choice screen.
    if (!roleChosen) {
      return location == Routes.chooseRole ? null : Routes.chooseRole;
    }
    return inSetup ? null : Routes.completeProfile;
  }

  // Past setup: keep each role inside its own area, but allow the shared chat
  // surface and the password-reset screen for both.
  if (isEmployer) {
    if (inEmployerArea ||
        inShared ||
        inAccountSettings ||
        location == Routes.newPassword) {
      return null;
    }
    return Routes.employerDashboard;
  }
  // A seeker may open the create-company page — creating a company is how
  // an account becomes an employer (Profile → "Become an employer"). The
  // rest of the employer area stays closed until the role has changed.
  final becomingEmployer = location == Routes.employerOnboard;
  if (inAuth ||
      inOnboarding ||
      inChooseLanguage ||
      (inEmployerArea && !becomingEmployer)) {
    return Routes.home;
  }
  return null;
}

/// Binds [resolveRedirect] to current app state.
String? redirectFromRef(Ref ref, String location) {
  return resolveRedirect(
    hasSupabase: Env.hasSupabase,
    signedIn: ref.read(currentSessionProvider) != null,
    onboardingSeen: ref.read(appFlagsProvider).onboardingSeen,
    languageChosen: ref.read(appFlagsProvider).languageChosen,
    profileComplete: ref.read(appFlagsProvider).profileComplete,
    role: ref.read(appFlagsProvider).role,
    roleChosen: ref.read(appFlagsProvider).roleChosen,
    location: location,
  );
}

/// Restore a public vacancy after the normal auth/setup gates have run.
/// Only keep an allowlisted path in memory. Never retain a form, a query,
/// an external redirect, or a receipt for an application we haven't sent.
class PendingVacancy {
  static final _job = RegExp(
    r'^/jobs/[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}(?:/apply)?$',
  );
  String? _path;

  String? redirect(String location, String? next) {
    if (location == Routes.employerOnboard ||
        location == Routes.newPassword ||
        location == Routes.employerDashboard ||
        next == Routes.employerDashboard) {
      _path = null;
    } else if (location.startsWith('/jobs/')) {
      _path = next != null && _job.hasMatch(location) ? location : null;
    } else if (next == Routes.home ||
        (next == null && location == Routes.home)) {
      final pending = _path;
      _path = null;
      return pending ?? next;
    }
    return next;
  }
}

/// Lightweight [Listenable] for `GoRouter.refreshListenable`.
class RouterRefresh extends ChangeNotifier {
  void bump() => notifyListeners();
}
