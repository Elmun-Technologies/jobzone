import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/app/router/guards.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/shared/enums/enums.dart';

void main() {
  group('pending vacancy', () {
    const id = 'abcde123-1234-1234-1234-123456789abc';
    test('setup gates run first and resume the form just once', () {
      final pending = PendingVacancy();
      final link = Routes.applyJob(id);
      expect(
        pending.redirect(link, Routes.chooseLanguage),
        Routes.chooseLanguage,
      );
      expect(pending.redirect(Routes.home, Routes.signIn), Routes.signIn);
      expect(
        pending.redirect(Routes.signIn, Routes.chooseRole),
        Routes.chooseRole,
      );
      expect(
        pending.redirect(Routes.home, Routes.completeProfile),
        Routes.completeProfile,
      );
      expect(pending.redirect(Routes.home, null), link);
      expect(pending.redirect(Routes.home, null), isNull);
    });

    test(
      'existing seeker returns to details and employer discards the link',
      () {
        final pending = PendingVacancy();
        final link = Routes.jobDetails(id);
        pending.redirect(link, Routes.signIn);
        expect(pending.redirect(Routes.signIn, Routes.home), link);
        pending.redirect(link, Routes.signIn);
        expect(
          pending.redirect(Routes.signIn, Routes.employerDashboard),
          Routes.employerDashboard,
        );
        expect(pending.redirect(Routes.home, null), isNull);
      },
    );

    test('never replay confirmation, static, external or invalid paths', () {
      for (final path in [
        Routes.applySuccess(id),
        Routes.suggestedJobs,
        Routes.recentJobs,
        '/jobs/$id/../auth/sign-in',
        '/jobs/$id?return=evil',
        'https://example.com/jobs/$id',
        '/jobs/a%2Fb',
      ]) {
        final pending = PendingVacancy();
        pending.redirect(path, Routes.signIn);
        expect(
          pending.redirect(Routes.signIn, Routes.home),
          Routes.home,
          reason: path,
        );
      }
    });
  });
  group('resolveRedirect', () {
    test('offline / no-backend mode never redirects', () {
      expect(
        resolveRedirect(
          hasSupabase: false,
          signedIn: false,
          onboardingSeen: false,
          profileComplete: false,
          location: Routes.home,
        ),
        isNull,
      );
    });

    test('splash is left alone', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: false,
          onboardingSeen: false,
          profileComplete: false,
          location: Routes.splash,
        ),
        isNull,
      );
    });

    test('unseen onboarding redirects to onboarding', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: false,
          onboardingSeen: false,
          profileComplete: false,
          location: Routes.home,
        ),
        Routes.onboarding,
      );
    });

    test('seen onboarding but signed out redirects to sign in', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: false,
          onboardingSeen: true,
          profileComplete: false,
          location: Routes.home,
        ),
        Routes.signIn,
      );
    });

    test('signed out may stay on auth routes', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: false,
          onboardingSeen: true,
          profileComplete: false,
          location: Routes.createAccount,
        ),
        isNull,
      );
    });

    test('signed in with incomplete profile redirects to complete profile', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: false,
          roleChosen: true,
          location: Routes.home,
        ),
        Routes.completeProfile,
      );
    });

    test('signed in with incomplete profile may stay in setup', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: false,
          roleChosen: true,
          location: Routes.setupJobType,
        ),
        isNull,
      );
    });

    test('fully onboarded user is sent home from auth screens', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: true,
          location: Routes.signIn,
        ),
        Routes.home,
      );
    });

    test('fully onboarded user can browse the app', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: true,
          location: Routes.home,
        ),
        isNull,
      );
    });
  });

  group('resolveRedirect — first-run language', () {
    test('onboarded user who has not chosen a language is sent to the '
        'language picker', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: false,
          onboardingSeen: true,
          languageChosen: false,
          profileComplete: false,
          location: Routes.home,
        ),
        Routes.chooseLanguage,
      );
    });

    test('user may stay on the language picker until they choose', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: false,
          onboardingSeen: true,
          languageChosen: false,
          profileComplete: false,
          location: Routes.chooseLanguage,
        ),
        isNull,
      );
    });

    test('language gate comes before onboarding', () {
      // Nothing chosen yet: the picker wins, so the slides that follow render
      // in the language the user just selected.
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: false,
          onboardingSeen: false,
          languageChosen: false,
          profileComplete: false,
          location: Routes.home,
        ),
        Routes.chooseLanguage,
      );
    });

    test('once chosen, the picker sends the user on to sign in', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: false,
          onboardingSeen: true,
          languageChosen: true,
          profileComplete: false,
          location: Routes.chooseLanguage,
        ),
        Routes.signIn,
      );
    });

    test('a fully onboarded user is bounced off the first-run picker', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          languageChosen: true,
          profileComplete: true,
          location: Routes.chooseLanguage,
        ),
        Routes.home,
      );
    });
  });

  group('resolveRedirect — role', () {
    test('signed-in user without a complete profile may pick a role', () {
      // The choose-role screen sits between verify and complete-profile.
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: false,
          location: Routes.chooseRole,
        ),
        isNull,
      );
    });

    test('new signed-in user without a chosen role must choose-role', () {
      // Covers Google OAuth: signed in, profile incomplete, role not yet picked.
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: false,
          location: Routes.home,
        ),
        Routes.chooseRole,
      );
    });

    test('new user must choose-role before complete-profile', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: false,
          location: Routes.completeProfile,
        ),
        Routes.chooseRole,
      );
    });

    test('onboarded employer is sent to the employer dashboard from home', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: true,
          role: UserRole.employer,
          location: Routes.home,
        ),
        Routes.employerDashboard,
      );
    });

    test('onboarded employer can browse the employer area', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: true,
          role: UserRole.employer,
          location: Routes.employerDashboard,
        ),
        isNull,
      );
    });

    test('onboarded employer is sent to dashboard from auth screens', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: true,
          role: UserRole.employer,
          location: Routes.signIn,
        ),
        Routes.employerDashboard,
      );
    });

    test('employer setup zone is create-company, not seeker preferences', () {
      // An employer mid-setup landing on a seeker preference page is bounced
      // back to complete-profile.
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: false,
          role: UserRole.employer,
          roleChosen: true,
          location: Routes.setupJobType,
        ),
        Routes.completeProfile,
      );
    });

    test('employer mid-setup may stay on create-company onboarding', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: false,
          role: UserRole.employer,
          roleChosen: true,
          location: Routes.employerOnboard,
        ),
        isNull,
      );
    });

    test('job seeker is kept out of the employer area', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: true,
          location: Routes.employerDashboard,
        ),
        Routes.home,
      );
    });

    test('onboarded job seeker may open create-company to become an '
        'employer', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: true,
          location: Routes.employerOnboard,
        ),
        isNull,
      );
    });

    test('a seeker mid-setup is not let into create-company', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: false,
          roleChosen: true,
          location: Routes.employerOnboard,
        ),
        Routes.completeProfile,
      );
    });

    test('the rest of the employer area stays closed to a seeker', () {
      for (final location in [
        Routes.employerJobs,
        Routes.employerPostJob,
        Routes.employerApplicants,
        Routes.employerCompany,
      ]) {
        expect(
          resolveRedirect(
            hasSupabase: true,
            signedIn: true,
            onboardingSeen: true,
            profileComplete: true,
            location: location,
          ),
          Routes.home,
          reason: location,
        );
      }
    });

    test('onboarded employer can reach the shared chat surface', () {
      // Employers message candidates from /chat — they must not be bounced back
      // to the dashboard.
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: true,
          role: UserRole.employer,
          location: Routes.chatDetail('c1'),
        ),
        isNull,
      );
    });

    test('password reset is reachable for an onboarded seeker', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: true,
          location: Routes.newPassword,
        ),
        isNull,
      );
    });

    test('password reset is reachable for an onboarded employer', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: true,
          role: UserRole.employer,
          location: Routes.newPassword,
        ),
        isNull,
      );
    });

    test('password reset is reachable during recovery even with an '
        'incomplete profile (e.g. straight after sign-out)', () {
      expect(
        resolveRedirect(
          hasSupabase: true,
          signedIn: true,
          onboardingSeen: true,
          profileComplete: false,
          roleChosen: false,
          location: Routes.newPassword,
        ),
        isNull,
      );
    });

    test('onboarded employer can reach account settings, language, '
        'password, notifications, help and privacy', () {
      // EmployerShell has no account tab, so these are only reachable via
      // CompanyManagePage's settings entry / deep link — the guard must not
      // bounce them. App Store 5.1.1(v) requires delete-account (settings)
      // stay reachable in-app for any account-creating role.
      for (final location in [
        Routes.accountSettings,
        Routes.accountLanguage,
        Routes.accountPassword,
        Routes.accountNotificationSettings,
        Routes.accountHelp,
        Routes.accountPrivacy,
        Routes.telegramChannels,
      ]) {
        expect(
          resolveRedirect(
            hasSupabase: true,
            signedIn: true,
            onboardingSeen: true,
            profileComplete: true,
            role: UserRole.employer,
            location: location,
          ),
          isNull,
          reason: '$location should be reachable by an employer',
        );
      }
    });

    test('onboarded employer is still kept out of seeker-only account '
        'screens', () {
      // Only the role-agnostic slice of /account/* opened up above — résumé,
      // applications, seeking status, saved searches and subscriptions are
      // seeker concepts an employer account has no use for.
      for (final location in [
        Routes.accountPersonalInfo,
        Routes.accountAnalytics,
        Routes.accountApplications,
        Routes.accountSeekingStatus,
        Routes.savedSearches,
        Routes.subscriptions,
        Routes.plans,
        Routes.myPlan,
        Routes.resumeViews,
        Routes.collections,
        Routes.verification,
        Routes.applicationScreening('a1'),
      ]) {
        expect(
          resolveRedirect(
            hasSupabase: true,
            signedIn: true,
            onboardingSeen: true,
            profileComplete: true,
            role: UserRole.employer,
            location: location,
          ),
          Routes.employerDashboard,
          reason: '$location should still bounce an employer',
        );
      }
    });

    test('each role reaches its own plans screens', () {
      for (final location in [
        Routes.plans,
        Routes.planCheckout('seeker_start'),
        Routes.myPlan,
        // The candidate's AI screening sits under their applications.
        Routes.applicationScreening('a1'),
      ]) {
        expect(
          resolveRedirect(
            hasSupabase: true,
            signedIn: true,
            onboardingSeen: true,
            profileComplete: true,
            role: UserRole.jobSeeker,
            location: location,
          ),
          isNull,
          reason: '$location should open for a seeker',
        );
      }
      for (final location in [
        Routes.employerPlans,
        Routes.employerPlanCheckout('employer_start'),
        Routes.employerMyPlan,
        Routes.employerAnalytics,
        // AI screening (0121): the vacancy's page and a scorecard.
        Routes.employerJobScreening('j1'),
        Routes.employerScreeningDetail('j1', 'a1'),
      ]) {
        expect(
          resolveRedirect(
            hasSupabase: true,
            signedIn: true,
            onboardingSeen: true,
            profileComplete: true,
            role: UserRole.employer,
            location: location,
          ),
          isNull,
          reason: '$location should open for an employer',
        );
        expect(
          resolveRedirect(
            hasSupabase: true,
            signedIn: true,
            onboardingSeen: true,
            profileComplete: true,
            role: UserRole.jobSeeker,
            location: location,
          ),
          Routes.home,
          reason: '$location should bounce a seeker',
        );
      }
    });

    test('offline mode never redirects regardless of role', () {
      expect(
        resolveRedirect(
          hasSupabase: false,
          signedIn: false,
          onboardingSeen: false,
          profileComplete: false,
          role: UserRole.employer,
          location: Routes.home,
        ),
        isNull,
      );
    });
  });

  group('UserRole.fromWire', () {
    test('round-trips known wire values', () {
      expect(UserRole.fromWire('job_seeker'), UserRole.jobSeeker);
      expect(UserRole.fromWire('employer'), UserRole.employer);
    });

    test('returns null for unknown or missing values', () {
      expect(UserRole.fromWire('admin'), isNull);
      expect(UserRole.fromWire(null), isNull);
    });
  });
}
