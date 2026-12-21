import 'subscription_plan.dart';

/// A published, user-eligible offer. The checkout asks the server for a
/// fresh quote using only the public code, never an amount from this object.
class PlanOffer {
  const PlanOffer(this.planCode, this.quote, this.validUntil);

  final String planCode;
  final PromoQuote quote;
  final DateTime validUntil;

  static PlanOffer? read(Map<String, dynamic> row) {
    final until = DateTime.tryParse('${row['valid_until']}');
    final plan = row['plan_code'];
    if (row['list_price'] is! num ||
        row['amount'] is! num ||
        row['percent_off'] is! int) {
      return null;
    }
    final quote = PromoQuote.fromMap({
      ...row,
      'list_price_uzs': row['list_price'],
      'amount_uzs': row['amount'],
    });
    if (plan is! String ||
        plan.isEmpty ||
        until == null ||
        !isPromoShape(quote.code) ||
        quote.percentOff < 1 ||
        quote.percentOff > 99 ||
        quote.amountUzs <= 0 ||
        quote.amountUzs >= quote.listPriceUzs) {
      return null;
    }
    return PlanOffer(plan, quote, until);
  }

  bool appliesTo(SubscriptionPlan plan, DateTime now) =>
      !plan.isFree &&
      plan.code == planCode &&
      plan.priceUzs == quote.listPriceUzs &&
      validUntil.isAfter(now);
}

bool canTryPlan(SubscriptionPlan plan, MySubscription? mine) =>
    mine != null &&
    mine.enabled &&
    mine.audience == plan.audience &&
    mine.rank == 0 &&
    mine.trialAvailable &&
    plan.trialDays > 0 &&
    !plan.isFree;

/// AI screening has a separate deployment switch, even on entitled plans.
bool showPlanFeature(PlanFeature f, bool aiEnabled) =>
    f.key != 'ai_screening' || aiEnabled;

typedef Upgrade = ({
  SubscriptionPlan plan,
  List<PlanFeature> gains,
  Map<String, PlanFeature> current,
});

/// Compare the active account's actual entitlements with the next available
/// paid tier. A previously purchased tier may no longer be in the catalog.
Upgrade? nextUpgrade(
  List<SubscriptionPlan> plans,
  MySubscription? mine, {
  required bool aiEnabled,
}) {
  if (mine == null || !mine.enabled) return null;
  final next = plansFor(
    plans,
    mine.audience,
  ).where((p) => p.rank > mine.rank && !p.isFree).firstOrNull;
  if (next == null) return null;
  final active = {
    for (final f in entitlementFeatures(mine.audience, mine.entitlements))
      f.key: f,
  };
  final gains = featureGains(
    planFeatures(next),
    active,
  ).where((f) => f.live && showPlanFeature(f, aiEnabled)).toList();
  if (gains.isEmpty) return null;
  return (plan: next, gains: gains, current: active);
}
