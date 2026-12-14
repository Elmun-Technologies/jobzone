import '../../../localization/generated/app_localizations.dart';
import '../domain/subscription_plan.dart';

/// Localized words for the subscription catalog. The stored plan name stays
/// the brand word (Start, Plus, Pro…); everything around it comes from here.

String planFeatureLabel(AppLocalizations l, String key) => switch (key) {
  'early_access' => l.planFeatureEarlyAccess,
  'premium_collections' => l.planFeaturePremiumCollections,
  'instant_alerts' => l.planFeatureInstantAlerts,
  'saved_searches' => l.planFeatureSavedSearches,
  'application_priority' => l.planFeatureApplicationPriority,
  'resume_priority' => l.planFeatureResumePriority,
  'resume_views' => l.planFeatureResumeViews,
  'resume_broadcast' => l.planFeatureResumeBroadcast,
  'fast_verification' => l.planFeatureFastVerification,
  'applicant_filters' => l.planFeatureApplicantFilters,
  'screening_autosort' => l.planFeatureScreeningAutosort,
  'candidate_contacts' => l.planFeatureCandidateContacts,
  'candidate_invites' => l.planFeatureCandidateInvites,
  'brand_listings' => l.planFeatureBrandListings,
  'premium_listings' => l.planFeaturePremiumListings,
  'vetted_shortlist' => l.planFeatureVettedShortlist,
  'verified_shortlist' => l.planFeatureVerifiedShortlist,
  'premium_employer' => l.planFeaturePremiumEmployer,
  'analytics' => l.planFeatureAnalytics,
  'ai_screening' => l.planFeatureAiScreening,
  _ => key,
};

/// The value beside a feature: nothing for a flag, "Unlimited", "5 a month".
String? planFeatureValue(AppLocalizations l, PlanFeature f) => switch (f.kind) {
  FeatureValueKind.on => null,
  FeatureValueKind.unlimited => l.planUnlimited,
  FeatureValueKind.limit =>
    kTotalLimitFeatures.contains(f.key)
        ? l.planTotalCount(f.count)
        : l.planPerMonthCount(f.count),
};

String? planTagline(AppLocalizations l, String code) => switch (code) {
  'seeker_free' => l.planTaglineSeekerFree,
  'seeker_start' => l.planTaglineSeekerStart,
  'seeker_plus' => l.planTaglineSeekerPlus,
  'seeker_pro' => l.planTaglineSeekerPro,
  'employer_free' => l.planTaglineEmployerFree,
  'employer_start' => l.planTaglineEmployerStart,
  'employer_business' => l.planTaglineEmployerBusiness,
  'employer_pro' => l.planTaglineEmployerPro,
  _ => null,
};

/// A database refusal in the person's language. Null for "unknown" — the
/// caller shows its generic error.
String? subscriptionErrorLabel(AppLocalizations l, SubscriptionError e) =>
    switch (e) {
      SubscriptionError.disabled => l.planErrDisabled,
      SubscriptionError.unknownPlan => l.planErrUnknownPlan,
      SubscriptionError.wrongAudience => l.planErrWrongAudience,
      SubscriptionError.trialUsed => l.planErrTrialUsed,
      SubscriptionError.noTrial => l.planErrNoTrial,
      SubscriptionError.insufficientFunds => l.planErrInsufficient,
      SubscriptionError.notOwner => l.planErrNotOwner,
      SubscriptionError.promoInvalid => l.planErrPromoInvalid,
      SubscriptionError.promoExpired => l.planErrPromoExpired,
      SubscriptionError.promoNotForPlan => l.planErrPromoNotForPlan,
      SubscriptionError.promoUsed => l.planErrPromoUsed,
      SubscriptionError.promoUsedUp => l.planErrPromoUsedUp,
      SubscriptionError.signedOut || SubscriptionError.unknown => null,
    };

String orderStatusLabel(AppLocalizations l, String status) => switch (status) {
  'paid' => l.myPlanStatusPaid,
  'cancelled' => l.myPlanStatusCancelled,
  'refunded' => l.myPlanStatusRefunded,
  _ => l.myPlanStatusPending,
};

String periodSourceLabel(AppLocalizations l, String source) => switch (source) {
  'wallet' => l.myPlanSourceWallet,
  'admin' => l.myPlanSourceAdmin,
  'trial' => l.myPlanSourceTrial,
  _ => l.myPlanSourceGateway,
};
