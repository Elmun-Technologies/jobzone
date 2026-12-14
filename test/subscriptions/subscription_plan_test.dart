import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/subscriptions/domain/subscription_plan.dart';

import 'plan_fixtures.dart';

SubscriptionPlan plan(String code) => kPlans.firstWhere((p) => p.code == code);

void main() {
  group('plansFor', () {
    test('keeps one side, cheapest first', () {
      final seeker = plansFor(kPlans.reversed.toList(), PlanAudience.seeker);
      expect(seeker.map((p) => p.code), [
        'seeker_free',
        'seeker_start',
        'seeker_plus',
        'seeker_pro',
      ]);
    });
  });

  group('planFeatures', () {
    test('follows the catalog order, not the stored one', () {
      expect(planFeatures(plan('seeker_start')).map((f) => f.key), [
        'early_access',
        'premium_collections',
        'instant_alerts',
        'saved_searches',
      ]);
    });

    test('reads flags, limits and "no limit"', () {
      final byKey = {
        for (final f in planFeatures(plan('employer_pro'))) f.key: f,
      };
      expect(byKey['applicant_filters']!.kind, FeatureValueKind.on);
      expect(byKey['candidate_contacts']!.kind, FeatureValueKind.unlimited);
      final start = {
        for (final f in planFeatures(plan('employer_start'))) f.key: f,
      };
      expect(start['candidate_contacts']!.kind, FeatureValueKind.limit);
      expect(start['candidate_contacts']!.count, 20);
    });

    test('marks the features the database enforces as live', () {
      final live = planFeatures(
        plan('seeker_pro'),
      ).where((f) => f.live).map((f) => f.key);
      // Web twin: LIVE_FEATURES (webapp lib/subscriptions.ts).
      // Every seeker feature is enforced since 0119.
      expect(live, [
        'early_access',
        'premium_collections',
        'instant_alerts',
        'saved_searches',
        'application_priority',
        'resume_priority',
        'resume_views',
        'resume_broadcast',
        'fast_verification',
      ]);
      expect(
        planFeatures(
          plan('employer_pro'),
        ).where((f) => f.live).map((f) => f.key),
        [
          'applicant_filters',
          'screening_autosort',
          'candidate_contacts',
          'candidate_invites',
          'premium_listings',
          'vetted_shortlist',
          'verified_shortlist',
          'premium_employer',
          'analytics',
          'ai_screening',
        ],
      );
    });

    test('enforces every catalog feature', () {
      // Nothing a plan sells is "coming soon" any more (0119/0120).
      for (final keys in kPlanFeatureOrder.values) {
        for (final k in keys) {
          expect(kLivePlanFeatures, contains(k), reason: k);
        }
      }
    });

    test('a saved-search limit is a total, not a monthly one', () {
      expect(kTotalLimitFeatures, contains('saved_searches'));
      expect(kTotalLimitFeatures, isNot(contains('candidate_contacts')));
    });

    test('reads the saved-search limit refusal', () {
      expect(savedSearchLimitOf('saved_search_limit', '2')?.limit, 2);
      expect(savedSearchLimitOf('saved_search_limit', null)?.limit, 0);
      expect(savedSearchLimitOf('saved_search_invalid_name', '2'), isNull);
      expect(savedSearchLimitOf(null, null), isNull);
    });

    test('reads a résumé viewer row', () {
      final v = ResumeViewer.fromMap({
        'company_id': 'c1',
        'company_name': 'Ombor',
        'logo_url': null,
        'viewed_at': '2026-12-01T10:00:00Z',
        'views': 3,
      });
      expect(v.companyName, 'Ombor');
      expect(v.views, 3);
      expect(v.viewedAt.toUtc().day, 1);
    });

    test('leaves out a flag that is off and a limit of 0', () {
      final p = SubscriptionPlan.fromMap({
        'code': 'x',
        'audience': 'seeker',
        'rank': 1,
        'name': 'X',
        'price_uzs': 1,
        'entitlements': {'early_access': false, 'saved_searches': 0},
      });
      expect(planFeatures(p), isEmpty);
    });
  });

  group('addedFeatures', () {
    test('shows what a plan adds over the one below it', () {
      final added = addedFeatures(plan('seeker_plus'), plan('seeker_start'));
      expect(added.map((f) => f.key), [
        'application_priority',
        'resume_priority',
        'resume_views',
      ]);
    });

    test('a larger limit or "no limit" counts as added', () {
      final added = addedFeatures(
        plan('employer_pro'),
        plan('employer_business'),
      ).map((f) => f.key);
      expect(added, contains('candidate_contacts'));
      expect(added, contains('premium_listings'));
      expect(added, isNot(contains('analytics')));
    });

    test('the first plan shows everything it gives', () {
      expect(addedFeatures(plan('seeker_free'), null).map((f) => f.key), [
        'saved_searches',
      ]);
    });
  });

  group('MySubscription', () {
    test('reads my_subscription() and the trial flag', () {
      expect(kSeekerOnPlus.planCode, 'seeker_plus');
      expect(kSeekerOnPlus.isPaid, isTrue);
      expect(kSeekerOnPlus.trialAvailable, isTrue);
      expect(kSeekerOnPlus.has('early_access'), isTrue);
      expect(kSeekerOnPlus.has('fast_verification'), isFalse);
    });

    test('nothing is gated while the switch is off', () {
      final off = MySubscription.fromMap({
        'plan_code': 'seeker_free',
        'audience': 'seeker',
        'rank': 0,
        'name': 'Bepul',
        'entitlements': {'saved_searches': 2},
        'enabled': false,
      });
      expect(off.isPaid, isFalse);
      expect(off.has('early_access'), isTrue);
    });
  });

  group('promo codes', () {
    test('normalizes what a person types', () {
      expect(normalizePromo(' yolLla 20 '), 'YOLLLA20');
      expect(isPromoShape('YOLLLA20'), isTrue);
      expect(isPromoShape('AB'), isFalse);
      expect(isPromoShape('YO LLA'), isFalse);
    });
  });

  group('subscriptionErrorOf', () {
    test('maps every database refusal', () {
      const cases = {
        'subscriptions_disabled': SubscriptionError.disabled,
        'unknown_plan': SubscriptionError.unknownPlan,
        'wrong_audience': SubscriptionError.wrongAudience,
        'trial_used': SubscriptionError.trialUsed,
        'no_trial': SubscriptionError.noTrial,
        'insufficient_funds': SubscriptionError.insufficientFunds,
        'not_owner': SubscriptionError.notOwner,
        'company_blocked': SubscriptionError.notOwner,
        'promo_invalid': SubscriptionError.promoInvalid,
        'promo_expired': SubscriptionError.promoExpired,
        'promo_not_for_plan': SubscriptionError.promoNotForPlan,
        'promo_already_used': SubscriptionError.promoUsed,
        'promo_used_up': SubscriptionError.promoUsedUp,
        'not_authenticated': SubscriptionError.signedOut,
        'boom': SubscriptionError.unknown,
      };
      cases.forEach((msg, want) {
        expect(subscriptionErrorOf(msg), want, reason: msg);
      });
      expect(subscriptionErrorOf(null), SubscriptionError.unknown);
    });
  });

  group('earlyAccessRunning', () {
    final now = DateTime.utc(2026, 12, 13, 10);
    test('runs only before the end', () {
      expect(earlyAccessRunning(null, now), isFalse);
      expect(
        earlyAccessRunning(now.add(const Duration(hours: 1)), now),
        isTrue,
      );
      expect(
        earlyAccessRunning(now.subtract(const Duration(minutes: 1)), now),
        isFalse,
      );
    });
  });
}
