import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../monetization/domain/promotion.dart' show formatUzs;
import '../data/subscription_repository.dart';
import '../domain/subscription_plan.dart';
import 'subscription_labels.dart';

/// The four plans of the account's side (a seeker sees seeker plans, an
/// employer employer plans — one account is one role). Each card says what
/// the plan adds over the one below it; a feature the product does not
/// enforce yet carries "Soon", so nobody pays for a promise.
class PlansPage extends ConsumerWidget {
  const PlansPage({super.key, required this.audience});

  final PlanAudience audience;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    final plansAsync = ref.watch(subscriptionPlansProvider);
    final mine = ref.watch(mySubscriptionProvider).value;
    final enabled = mine?.enabled ?? false;

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.plansTitle),
            ),
            Expanded(
              child: plansAsync.when(
                loading: () => const JzLoader(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () => ref.invalidate(subscriptionPlansProvider),
                ),
                data: (all) {
                  final plans = plansFor(all, audience);
                  return RefreshIndicator(
                    onRefresh: () async {
                      ref.invalidate(subscriptionPlansProvider);
                      ref.invalidate(mySubscriptionProvider);
                      await ref.read(subscriptionPlansProvider.future);
                    },
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(
                        AppSpacing.lg,
                        0,
                        AppSpacing.lg,
                        AppSpacing.xl,
                      ),
                      children: [
                        Text(
                          audience == PlanAudience.employer
                              ? l.plansSubtitleEmployer
                              : l.plansSubtitleSeeker,
                          style: context.text.bodyMedium?.copyWith(
                            color: colors.textSecondary,
                          ),
                        ),
                        const SizedBox(height: AppSpacing.lg),
                        if (!enabled) ...[
                          PlanNotice(
                            icon: Icons.info_outline_rounded,
                            text: l.planDisabled,
                          ),
                          const SizedBox(height: AppSpacing.lg),
                        ],
                        for (var i = 0; i < plans.length; i++) ...[
                          _PlanCard(
                            plan: plans[i],
                            lower: i == 0 ? null : plans[i - 1],
                            mine: mine,
                            enabled: enabled,
                          ),
                          const SizedBox(height: AppSpacing.md),
                        ],
                        if (audience == PlanAudience.seeker) ...[
                          const SizedBox(height: AppSpacing.sm),
                          _InfoLine(
                            icon: Icons.bolt_rounded,
                            text: l.planEarlyAccessInfo,
                          ),
                        ],
                        _InfoLine(
                          icon: Icons.verified_user_outlined,
                          text: l.planPayOfficial,
                        ),
                        _InfoLine(
                          icon: Icons.event_repeat_rounded,
                          text: l.planNoAutoRenew(
                            plans.length > 1 ? plans[1].durationDays : 30,
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PlanCard extends StatelessWidget {
  const _PlanCard({
    required this.plan,
    required this.lower,
    required this.mine,
    required this.enabled,
  });

  final SubscriptionPlan plan;
  final SubscriptionPlan? lower;
  final MySubscription? mine;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final current = mine != null && mine!.planCode == plan.code;
    // The middle paid plan is the one most people should look at first.
    final popular = plan.rank == 2;
    final features = addedFeatures(plan, lower);
    final tagline = planTagline(l, plan.code);
    final trial = plan.trialDays > 0 && (mine?.trialAvailable ?? false);

    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(
          color: current || popular ? colors.primary : colors.border,
          width: current || popular ? 1.5 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.xs,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                plan.name,
                style: context.text.titleMedium?.copyWith(
                  fontWeight: FontWeight.w800,
                ),
              ),
              if (current)
                PlanBadge(label: l.planCurrent)
              else if (popular)
                PlanBadge(label: l.planPopular),
            ],
          ),
          if (tagline != null) ...[
            const SizedBox(height: AppSpacing.xs),
            Text(
              tagline,
              style: context.text.bodySmall?.copyWith(
                color: colors.textSecondary,
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.md),
          Text.rich(
            TextSpan(
              children: [
                TextSpan(
                  text: plan.isFree ? l.planFree : formatUzs(plan.priceUzs),
                  style: context.text.titleLarge?.copyWith(
                    fontWeight: FontWeight.w800,
                  ),
                ),
                if (!plan.isFree)
                  TextSpan(
                    text: ' ${l.planPerMonth}',
                    style: context.text.bodySmall?.copyWith(
                      color: colors.textSecondary,
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          if (lower != null && !lower!.isFree)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.sm),
              child: Text(
                l.planEverythingIn(lower!.name),
                style: context.text.bodySmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          for (final f in features) PlanFeatureRow(feature: f),
          if (!plan.isFree && enabled && !current) ...[
            const SizedBox(height: AppSpacing.md),
            JzPrimaryButton(
              label: trial ? l.planTrialCta(plan.trialDays) : l.planChoose,
              onPressed: () => context.push(
                plan.audience == PlanAudience.employer
                    ? Routes.employerPlanCheckout(plan.code)
                    : Routes.planCheckout(plan.code),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// One line of what a plan gives: a check, the feature, and its monthly
/// limit or "Soon" when the product does not enforce it yet.
class PlanFeatureRow extends StatelessWidget {
  const PlanFeatureRow({super.key, required this.feature});

  final PlanFeature feature;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final value = planFeatureValue(l, feature);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            Icons.check_circle_rounded,
            size: 18,
            color: feature.live ? colors.success : colors.textSecondary,
          ),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text.rich(
              TextSpan(
                children: [
                  TextSpan(text: planFeatureLabel(l, feature.key)),
                  if (value != null)
                    TextSpan(
                      text: ' · $value',
                      style: TextStyle(color: colors.textSecondary),
                    ),
                ],
              ),
              style: context.text.bodyMedium?.copyWith(
                color: feature.live ? null : colors.textSecondary,
              ),
            ),
          ),
          if (!feature.live) ...[
            const SizedBox(width: AppSpacing.sm),
            PlanBadge(label: l.planSoon, muted: true),
          ],
        ],
      ),
    );
  }
}

class PlanBadge extends StatelessWidget {
  const PlanBadge({super.key, required this.label, this.muted = false});

  final String label;
  final bool muted;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: 2,
      ),
      decoration: BoxDecoration(
        color: muted ? colors.chipBackground : colors.primary,
        borderRadius: BorderRadius.circular(AppRadius.pill),
      ),
      child: Text(
        label,
        style: context.text.labelSmall?.copyWith(
          color: muted ? colors.textSecondary : colors.onPrimary,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

/// A tinted box with an icon and one message (switch off, payment pending…).
class PlanNotice extends StatelessWidget {
  const PlanNotice({
    super.key,
    required this.icon,
    required this.text,
    this.warning = false,
  });

  final IconData icon;
  final String text;
  final bool warning;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final accent = warning ? colors.warning : colors.primary;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: accent.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: accent.withValues(alpha: 0.35)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: accent),
          const SizedBox(width: AppSpacing.sm),
          Expanded(child: Text(text, style: context.text.bodySmall)),
        ],
      ),
    );
  }
}

class _InfoLine extends StatelessWidget {
  const _InfoLine({required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.sm),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 16, color: colors.textSecondary),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(
              text,
              style: context.text.bodySmall?.copyWith(
                color: colors.textSecondary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
