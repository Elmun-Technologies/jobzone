/// Subscriptions (0109, 0114) on mobile: the plan shape the plans screen and
/// the checkout read, which plan features the product enforces today, and
/// what a database refusal means for the person. Pure, so it unit-tests
/// without a device. Twin of `webapp/src/lib/subscriptions.ts` — the same
/// feature order, the same live list, the same error mapping.
library;

enum PlanAudience { seeker, employer }

/// A flag (`true`) or a monthly limit (a number; -1 = no limit).
typedef Entitlements = Map<String, Object>;

/// Reads a plan's `entitlements` jsonb defensively: only booleans and numbers.
Entitlements readEntitlements(Object? raw) {
  if (raw is! Map) return const {};
  final out = <String, Object>{};
  raw.forEach((k, v) {
    if (v is bool) out['$k'] = v;
    if (v is num) out['$k'] = v.toInt();
  });
  return out;
}

class SubscriptionPlan {
  const SubscriptionPlan({
    required this.code,
    required this.audience,
    required this.rank,
    required this.name,
    required this.priceUzs,
    this.durationDays = 30,
    this.trialDays = 0,
    this.entitlements = const {},
  });

  final String code;
  final PlanAudience audience;

  /// 0 is the free plan; a higher rank gives more.
  final int rank;
  final String name;
  final int priceUzs;
  final int durationDays;
  final int trialDays;
  final Entitlements entitlements;

  bool get isFree => rank == 0 || priceUzs == 0;

  factory SubscriptionPlan.fromMap(Map<String, dynamic> m) => SubscriptionPlan(
    code: '${m['code'] ?? ''}',
    audience: m['audience'] == 'employer'
        ? PlanAudience.employer
        : PlanAudience.seeker,
    rank: (m['rank'] as num?)?.toInt() ?? 0,
    name: '${m['name'] ?? ''}',
    priceUzs: (m['price_uzs'] as num?)?.round() ?? 0,
    durationDays: (m['duration_days'] as num?)?.toInt() ?? 30,
    trialDays: (m['trial_days'] as num?)?.toInt() ?? 0,
    entitlements: readEntitlements(m['entitlements']),
  );
}

/// The features shown on a plan card, in reading order, per audience. A key
/// must also have a `planFeature…` label in every locale
/// (`subscription_labels.dart`).
const Map<PlanAudience, List<String>> kPlanFeatureOrder = {
  PlanAudience.seeker: [
    'early_access',
    'premium_collections',
    'instant_alerts',
    'saved_searches',
    'application_priority',
    'resume_priority',
    'resume_views',
    'resume_broadcast',
    'fast_verification',
  ],
  PlanAudience.employer: [
    'applicant_filters',
    'screening_autosort',
    'candidate_contacts',
    'candidate_invites',
    'brand_listings',
    'premium_listings',
    'vetted_shortlist',
    'verified_shortlist',
    'premium_employer',
    'analytics',
    'ai_screening',
  ],
};

/// Features the product enforces today. Everything else a plan lists is shown
/// as "coming soon", so nobody pays for something that does not work yet.
/// Grows as each feature ships — keep in step with the web's `LIVE_FEATURES`.
const Set<String> kLivePlanFeatures = {
  'early_access',
  'premium_collections',
  'instant_alerts',
  'saved_searches',
  'application_priority',
  'resume_views',
  'resume_priority',
  'resume_broadcast',
  'fast_verification',
  'applicant_filters',
  'screening_autosort',
  'candidate_contacts',
  'candidate_invites',
  'brand_listings',
  'premium_listings',
  'vetted_shortlist',
  'verified_shortlist',
  'premium_employer',
  'analytics',
  'ai_screening',
};

/// Limits that count what a person holds at once, not what they use in a
/// month (a saved search stays until it is deleted): "up to 2", not "2 a
/// month". Twin of `TOTAL_LIMIT_FEATURES` (webapp `lib/subscriptions.ts`).
const Set<String> kTotalLimitFeatures = {'saved_searches'};

enum FeatureValueKind { on, unlimited, limit }

class PlanFeature {
  const PlanFeature({
    required this.key,
    required this.kind,
    this.count = 0,
    required this.live,
  });

  final String key;
  final FeatureValueKind kind;
  final int count;
  final bool live;
}

/// What a plan gives, in order. A flag that is off or a limit of 0 is left out.
List<PlanFeature> planFeatures(SubscriptionPlan plan) =>
    entitlementFeatures(plan.audience, plan.entitlements);

List<PlanFeature> entitlementFeatures(
  PlanAudience audience,
  Entitlements entitlements,
) {
  final out = <PlanFeature>[];
  for (final key in kPlanFeatureOrder[audience]!) {
    final v = entitlements[key];
    final live = kLivePlanFeatures.contains(key);
    if (v == true) {
      out.add(PlanFeature(key: key, kind: FeatureValueKind.on, live: live));
    } else if (v is int && v < 0) {
      out.add(
        PlanFeature(key: key, kind: FeatureValueKind.unlimited, live: live),
      );
    } else if (v is int && v > 0) {
      out.add(
        PlanFeature(
          key: key,
          kind: FeatureValueKind.limit,
          count: v,
          live: live,
        ),
      );
    }
  }
  return out;
}

/// The features [plan] adds over [lower] (a new key, or a larger limit). The
/// card shows these under "everything in" the lower plan.
List<PlanFeature> addedFeatures(
  SubscriptionPlan plan,
  SubscriptionPlan? lower,
) {
  final all = planFeatures(plan);
  if (lower == null) return all;
  return featureGains(all, {for (final f in planFeatures(lower)) f.key: f});
}

List<PlanFeature> featureGains(
  List<PlanFeature> all,
  Map<String, PlanFeature> below,
) {
  return all.where((f) {
    final b = below[f.key];
    if (b == null) return true;
    if (b.kind == FeatureValueKind.unlimited) return false;
    if (f.kind == FeatureValueKind.unlimited) return true;
    if (f.kind == FeatureValueKind.limit && b.kind == FeatureValueKind.limit) {
      return f.count > b.count;
    }
    return false;
  }).toList();
}

/// Plans of one audience, cheapest first.
List<SubscriptionPlan> plansFor(
  List<SubscriptionPlan> plans,
  PlanAudience audience,
) =>
    plans.where((p) => p.audience == audience).toList()
      ..sort((a, b) => a.rank.compareTo(b.rank));

/// What a person may type as a promo code (the database uppercases it).
String normalizePromo(String v) =>
    v.trim().toUpperCase().replaceAll(RegExp(r'\s+'), '');

bool isPromoShape(String v) => RegExp(r'^[A-Z0-9_-]{3,32}$').hasMatch(v);

/// The plan a person is on now (`my_subscription()`), plus whether their one
/// free trial is still unused (`my_trial_available()`).
class MySubscription {
  const MySubscription({
    required this.planCode,
    required this.audience,
    required this.rank,
    required this.name,
    this.entitlements = const {},
    this.endsAt,
    required this.enabled,
    this.trialAvailable = false,
  });

  final String planCode;
  final PlanAudience audience;
  final int rank;
  final String name;
  final Entitlements entitlements;

  /// When the paid period ends; null on the free plan.
  final DateTime? endsAt;

  /// The platform switch (`subscriptions_enabled()`).
  final bool enabled;
  final bool trialAvailable;

  bool get isPaid => rank > 0 && endsAt != null;

  /// Mirrors `has_entitlement(key)`: nothing is gated while the switch is off.
  bool has(String key) {
    if (!enabled) return true;
    final v = entitlements[key];
    return v == true || (v is int && v != 0);
  }

  factory MySubscription.fromMap(
    Map<String, dynamic> m, {
    bool trialAvailable = false,
  }) => MySubscription(
    planCode: '${m['plan_code'] ?? ''}',
    audience: m['audience'] == 'employer'
        ? PlanAudience.employer
        : PlanAudience.seeker,
    rank: (m['rank'] as num?)?.toInt() ?? 0,
    name: '${m['name'] ?? ''}',
    entitlements: readEntitlements(m['entitlements']),
    endsAt: m['ends_at'] != null ? DateTime.tryParse('${m['ends_at']}') : null,
    enabled: m['enabled'] == true,
    trialAvailable: trialAvailable,
  );
}

/// A promo code's price for one plan (`check_promo_code`).
class PromoQuote {
  const PromoQuote({
    required this.code,
    required this.percentOff,
    required this.listPriceUzs,
    required this.amountUzs,
  });

  final String code;
  final int percentOff;
  final int listPriceUzs;
  final int amountUzs;

  factory PromoQuote.fromMap(Map<String, dynamic> m) => PromoQuote(
    code: '${m['code'] ?? ''}',
    percentOff: (m['percent_off'] as num?)?.toInt() ?? 0,
    listPriceUzs: (m['list_price_uzs'] as num?)?.round() ?? 0,
    amountUzs: (m['amount_uzs'] as num?)?.round() ?? 0,
  );
}

/// One payment attempt (`subscription_orders`) or one period (`subscriptions`)
/// on the "My plan" screen.
class SubscriptionOrderRow {
  const SubscriptionOrderRow({
    required this.planCode,
    required this.amountUzs,
    required this.status,
    required this.createdAt,
    this.promoCode,
  });

  final String planCode;
  final int amountUzs;
  final String status;
  final DateTime createdAt;
  final String? promoCode;

  bool get isPaid => status == 'paid';

  factory SubscriptionOrderRow.fromMap(Map<String, dynamic> m) =>
      SubscriptionOrderRow(
        planCode: '${m['plan_code'] ?? ''}',
        amountUzs: (m['amount_uzs'] as num?)?.round() ?? 0,
        status: '${m['status'] ?? 'pending'}',
        createdAt:
            DateTime.tryParse('${m['created_at']}') ?? DateTime(1970, 1, 1),
        promoCode: m['promo_code'] as String?,
      );
}

class SubscriptionPeriodRow {
  const SubscriptionPeriodRow({
    required this.planCode,
    required this.startsAt,
    required this.endsAt,
    required this.source,
    this.cancelled = false,
  });

  final String planCode;
  final DateTime startsAt;
  final DateTime endsAt;

  /// gateway · wallet · admin · trial.
  final String source;
  final bool cancelled;

  factory SubscriptionPeriodRow.fromMap(Map<String, dynamic> m) =>
      SubscriptionPeriodRow(
        planCode: '${m['plan_code'] ?? ''}',
        startsAt:
            DateTime.tryParse('${m['starts_at']}') ?? DateTime(1970, 1, 1),
        endsAt: DateTime.tryParse('${m['ends_at']}') ?? DateTime(1970, 1, 1),
        source: '${m['source'] ?? 'gateway'}',
        cancelled: m['cancelled_at'] != null,
      );
}

enum SubscriptionError {
  disabled,
  unknownPlan,
  wrongAudience,
  trialUsed,
  noTrial,
  insufficientFunds,
  notOwner,
  promoInvalid,
  promoExpired,
  promoNotForPlan,
  promoUsed,
  promoUsedUp,
  signedOut,
  unknown,
}

/// A database exception message → the reason the person is shown.
SubscriptionError subscriptionErrorOf(String? message) {
  final m = message ?? '';
  if (m.contains('subscriptions_disabled')) return SubscriptionError.disabled;
  if (m.contains('unknown_plan')) return SubscriptionError.unknownPlan;
  if (m.contains('wrong_audience')) return SubscriptionError.wrongAudience;
  if (m.contains('trial_used')) return SubscriptionError.trialUsed;
  if (m.contains('no_trial')) return SubscriptionError.noTrial;
  if (m.contains('insufficient_funds')) {
    return SubscriptionError.insufficientFunds;
  }
  if (m.contains('not_owner') || m.contains('company_blocked')) {
    return SubscriptionError.notOwner;
  }
  if (m.contains('promo_invalid')) return SubscriptionError.promoInvalid;
  if (m.contains('promo_expired')) return SubscriptionError.promoExpired;
  if (m.contains('promo_not_for_plan')) {
    return SubscriptionError.promoNotForPlan;
  }
  if (m.contains('promo_already_used')) return SubscriptionError.promoUsed;
  if (m.contains('promo_used_up')) return SubscriptionError.promoUsedUp;
  if (m.contains('not_authenticated')) return SubscriptionError.signedOut;
  return SubscriptionError.unknown;
}

/// Whether the early-access window of a vacancy is still running at [now].
bool earlyAccessRunning(DateTime? until, DateTime now) =>
    until != null && until.isAfter(now);

/// A company that opened the seeker's résumé (0115 `my_resume_views()`).
class ResumeViewer {
  const ResumeViewer({
    required this.companyId,
    required this.companyName,
    this.logoUrl,
    required this.viewedAt,
    this.views = 1,
  });

  factory ResumeViewer.fromMap(Map<String, dynamic> m) => ResumeViewer(
    companyId: '${m['company_id'] ?? ''}',
    companyName: '${m['company_name'] ?? ''}',
    logoUrl: m['logo_url'] as String?,
    viewedAt: DateTime.tryParse('${m['viewed_at']}') ?? DateTime.now(),
    views: (m['views'] as num?)?.toInt() ?? 1,
  );

  final String companyId;
  final String companyName;
  final String? logoUrl;
  final DateTime viewedAt;
  final int views;
}

/// The database's refusal of a new saved search past the plan's limit.
class SavedSearchLimitReached implements Exception {
  const SavedSearchLimitReached(this.limit);
  final int limit;
}

/// Reads `saved_search_limit` (with the limit in the hint) from an error.
SavedSearchLimitReached? savedSearchLimitOf(String? message, String? hint) {
  if (message == null || !message.contains('saved_search_limit')) return null;
  return SavedSearchLimitReached(int.tryParse(hint ?? '') ?? 0);
}
