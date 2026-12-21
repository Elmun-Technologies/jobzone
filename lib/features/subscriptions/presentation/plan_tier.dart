import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../monetization/domain/promotion.dart' show formatUzs;
import '../domain/plan_comparison.dart';
import '../domain/subscription_plan.dart';
import 'plan_art.dart';
import 'plan_widgets.dart';
import 'subscription_labels.dart';

/// A comparison against the active account's benefits, including changed
/// monthly limits. The full catalog follows in rank order.
class UpgradePanel extends StatelessWidget {
  const UpgradePanel({
    super.key,
    required this.upgrade,
    required this.mine,
    required this.offer,
  });
  final Upgrade upgrade;
  final MySubscription mine;
  final PlanOffer? offer;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final plan = upgrade.plan;
    final accent = context.colors.accent;
    final gains = upgrade.gains;
    final title = context.text.headlineSmall?.copyWith(
      fontWeight: FontWeight.w800,
    );
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF302630), Color(0xFF1B1B20)],
        ),
        border: Border.all(color: const Color(0xFF614051)),
        borderRadius: BorderRadius.circular(AppRadius.xl),
      ),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              l.planNextTier,
              style: context.text.labelMedium?.copyWith(
                color: const Color(0xFFF9AED8),
              ),
            ),
            const SizedBox(height: AppSpacing.xs),
            Wrap(
              spacing: AppSpacing.sm,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(mine.rank == 0 ? l.planFree : mine.name, style: title),
                Icon(Icons.arrow_forward_rounded, color: accent),
                Text(plan.name, style: title?.copyWith(color: accent)),
              ],
            ),
            const SizedBox(height: AppSpacing.lg),
            // Include limit increases first, then new features in catalog order.
            for (final feature in [
              ...gains.where((f) => upgrade.current.containsKey(f.key)),
              ...gains.where((f) => !upgrade.current.containsKey(f.key)),
            ].take(3))
              PlanFeatureRow(
                feature: feature,
                previous: upgrade.current[feature.key],
                accent: accent,
              ),
            const SizedBox(height: AppSpacing.sm),
            _Price(plan: plan, offer: offer),
            const SizedBox(height: AppSpacing.md),
            _Choose(plan: plan, mine: mine, offer: offer, accent: accent),
          ],
        ),
      ),
    );
  }
}

class PlanTier extends StatelessWidget {
  const PlanTier({
    super.key,
    required this.plan,
    required this.mine,
    required this.aiEnabled,
    required this.offer,
  });
  final SubscriptionPlan plan;
  final MySubscription? mine;
  final bool aiEnabled;
  final PlanOffer? offer;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final current = mine?.planCode == plan.code;
    final (start, end, ink) = switch (plan.rank) {
      0 => (const Color(0xFF37373E), const Color(0xFF282831), Colors.white),
      1 => (
        const Color(0xFF61F1DE),
        const Color(0xFF20CDBF),
        JzColors.brandInk,
      ),
      2 => (
        const Color(0xFFFF9BCE),
        const Color(0xFFFF5DAE),
        JzColors.brandInk,
      ),
      _ => (const Color(0xFF2453DF), const Color(0xFF1438BB), Colors.white),
    };
    final accent = plan.rank >= 3 ? const Color(0xFF9CB6FF) : start;
    final features = planFeatures(
      plan,
    ).where((f) => showPlanFeature(f, aiEnabled));
    final canBuy = mine?.enabled == true && !plan.isFree && !current;
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: context.colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(
          color: current ? context.colors.accent : const Color(0xFF38383F),
          width: current ? 1.5 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(colors: [start, end]),
            ),
            child: CustomPaint(
              painter: const PlanStripes(),
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.lg),
                child: Wrap(
                  spacing: AppSpacing.md,
                  runSpacing: AppSpacing.sm,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      plan.rank == 0 ? l.planFree : plan.name,
                      style: context.text.headlineMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                        color: ink,
                      ),
                    ),
                    if (current) PlanBadge(label: l.planCurrent),
                  ],
                ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (!plan.isFree) ...[
                  _Price(plan: plan, offer: canBuy ? offer : null),
                  const SizedBox(height: AppSpacing.md),
                ] else if (features.isEmpty)
                  Text(planTagline(l, plan.code) ?? l.planFreeNote),
                for (final feature in features)
                  PlanFeatureRow(
                    feature: feature,
                    accent: plan.isFree ? Colors.white70 : accent,
                  ),
                if (plan.rank == 0 && mine != null) ...[
                  const SizedBox(height: AppSpacing.sm),
                  OutlinedButton(
                    onPressed: () {
                      if (plan.audience == PlanAudience.employer) {
                        context.push(Routes.employerPostJob);
                      } else {
                        context.go(Routes.explore);
                      }
                    },
                    child: Text(
                      plan.audience == PlanAudience.employer
                          ? l.postJobCta
                          : l.emptyBrowseJobs,
                    ),
                  ),
                ],
                if (canBuy) ...[
                  const SizedBox(height: AppSpacing.sm),
                  _Choose(
                    plan: plan,
                    mine: mine!,
                    offer: offer,
                    accent: accent,
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Price extends StatelessWidget {
  const _Price({required this.plan, required this.offer});
  final SubscriptionPlan plan;
  final PlanOffer? offer;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final q = offer?.quote;
    final amount = q?.amountUzs ?? plan.priceUzs;
    final muted = context.text.bodySmall?.copyWith(
      color: const Color(0xFFC4C1C8),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (offer case final promotion?) ...[
          Wrap(
            spacing: AppSpacing.sm,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                formatUzs(promotion.quote.listPriceUzs),
                style: muted?.copyWith(decoration: TextDecoration.lineThrough),
              ),
              Text(
                l.planPromoApplied(promotion.quote.percentOff),
                style: context.text.labelLarge?.copyWith(
                  color: context.colors.accent,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
          Text(
            l.planOfferUntil(
              DateFormat.yMMMd(
                Localizations.localeOf(context).languageCode,
              ).add_Hm().format(promotion.validUntil.toLocal()),
            ),
            style: muted,
          ),
          const SizedBox(height: AppSpacing.xs),
        ],
        Wrap(
          spacing: AppSpacing.sm,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
              formatUzs(amount),
              style: context.text.headlineSmall?.copyWith(
                fontWeight: FontWeight.w800,
              ),
            ),
            Text('/ ${l.planPeriodDays(plan.durationDays)}', style: muted),
          ],
        ),
        if (plan.durationDays > 1 && amount >= plan.durationDays)
          Text(
            l.planDaily(formatUzs((amount / plan.durationDays).round())),
            style: muted,
          ),
      ],
    );
  }
}

class _Choose extends StatelessWidget {
  const _Choose({
    required this.plan,
    required this.mine,
    required this.offer,
    required this.accent,
  });
  final SubscriptionPlan plan;
  final MySubscription mine;
  final PlanOffer? offer;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final trial = canTryPlan(plan, mine);
    final route = plan.audience == PlanAudience.employer
        ? Routes.employerPlanCheckout(plan.code)
        : Routes.planCheckout(plan.code);
    return FilledButton(
      onPressed: () => context.push(route, extra: offer?.quote.code),
      style: FilledButton.styleFrom(
        foregroundColor: JzColors.brandInk,
        backgroundColor: accent,
        minimumSize: const Size.fromHeight(50),
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md,
          vertical: AppSpacing.md,
        ),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Flexible(
            child: Text(
              trial
                  ? l.planTrialCta(plan.trialDays)
                  : l.planSelectNamed(plan.name),
              textAlign: TextAlign.center,
              style: const TextStyle(fontWeight: FontWeight.w800),
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          const Icon(Icons.arrow_forward_rounded, size: 19),
        ],
      ),
    );
  }
}
