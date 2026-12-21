import '../../hiring/plan_hint.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../ai_screening/data/ai_screening_repository.dart';
import '../data/subscription_repository.dart';
import '../domain/plan_comparison.dart';
import '../domain/subscription_plan.dart';
import 'plan_art.dart';
import 'plan_tier.dart';
import 'plan_widgets.dart';

export 'plan_widgets.dart';

class PlansPage extends StatelessWidget {
  const PlansPage({super.key, required this.audience});
  final PlanAudience audience;

  @override
  Widget build(BuildContext context) => Theme(
    data: AppTheme.dark(),
    child: _Catalog(audience: audience),
  );
}

class _Catalog extends ConsumerWidget {
  const _Catalog({required this.audience});
  final PlanAudience audience;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final plans = ref.watch(subscriptionPlansProvider);
    final subscription = ref.watch(mySubscriptionProvider);
    final mine = subscription.asData?.value;
    final employer = audience == PlanAudience.employer;
    final enabled = mine != null && mine.enabled && mine.audience == audience;

    Future<void> refresh() async {
      ref.invalidate(planOffersProvider);
      if (employer) ref.invalidate(screeningQuotaProvider);
      try {
        await Future.wait<Object?>([
          ref.refresh(subscriptionPlansProvider.future),
          ref.refresh(mySubscriptionProvider.future),
        ]);
      } catch (_) {
        // The error state below retries both sources together.
      }
    }

    Widget body() {
      if (plans.hasError || subscription.hasError) {
        return JzErrorState(
          title: l.errorTitle,
          message: l.errUnknown,
          onRetry: refresh,
        );
      }
      if (plans.isLoading || subscription.isLoading) return const JzLoader();
      final tiers = plansFor(plans.requireValue, audience);
      if (tiers.isEmpty) {
        return JzErrorState(message: l.planErrUnknownPlan, onRetry: refresh);
      }
      final ai =
          employer && ref.watch(screeningQuotaProvider).value?.enabled == true;
      final offers = enabled
          ? ref.watch(planOffersProvider).asData?.value ?? const <PlanOffer>[]
          : const <PlanOffer>[];
      final now = DateTime.now();
      PlanOffer? offer(SubscriptionPlan p) =>
          offers.where((o) => o.appliesTo(p, now)).firstOrNull;
      final next = enabled ? nextUpgrade(tiers, mine, aiEnabled: ai) : null;
      final current = mine?.audience == audience ? mine : null;
      return RefreshIndicator(
        onRefresh: refresh,
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 800),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 32),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _Hero(employer: employer),
                    if (enabled) PlanHint(tiers, mine.planCode, employer),
                    if (!enabled)
                      PlanNotice(
                        icon: Icons.info_outline_rounded,
                        text: mine != null && mine.audience != audience
                            ? l.planErrWrongAudience
                            : l.planDisabled,
                      )
                    else if (next != null)
                      UpgradePanel(
                        upgrade: next,
                        mine: mine,
                        offer: offer(next.plan),
                      ),
                    const SizedBox(height: AppSpacing.xl),
                    Text(
                      l.planCompare,
                      style: context.text.headlineSmall?.copyWith(
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    LayoutBuilder(
                      builder: (context, constraints) {
                        final width = constraints.maxWidth;
                        final cardWidth = width >= 660
                            ? (width - AppSpacing.lg) / 2
                            : width;
                        return Wrap(
                          spacing: AppSpacing.lg,
                          runSpacing: AppSpacing.lg,
                          children: [
                            for (final plan in tiers)
                              SizedBox(
                                width: cardWidth,
                                child: PlanTier(
                                  key: ValueKey(plan.code),
                                  plan: plan,
                                  mine: current,
                                  aiEnabled: ai,
                                  offer: offer(plan),
                                ),
                              ),
                          ],
                        );
                      },
                    ),
                    if (enabled) ...[
                      const SizedBox(height: AppSpacing.lg),
                      PlanNotice(
                        icon: Icons.event_repeat_rounded,
                        text: l.planManualRenewal,
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        centerTitle: false,
        title: Wrap(
          spacing: AppSpacing.sm,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
              'yolla',
              style: TextStyle(
                fontFamily: AppTypography.logoFontFamily,
                fontSize: 23,
                color: context.colors.accent,
                letterSpacing: -1,
              ),
            ),
            Text(l.plansTitle, style: context.text.titleSmall),
          ],
        ),
        actions: [
          if (enabled)
            IconButton(
              tooltip: l.myPlanTitle,
              icon: const Icon(Icons.account_circle_outlined),
              onPressed: () => context.push(
                employer ? Routes.employerMyPlan : Routes.myPlan,
              ),
            ),
        ],
      ),
      body: SafeArea(
        child: DecoratedBox(
          decoration: const BoxDecoration(
            gradient: RadialGradient(
              center: Alignment(.79, -.80),
              radius: .68,
              colors: [Color(0xFF61163E), Color(0xFF2B1423), Color(0xFF111113)],
            ),
          ),
          child: body(),
        ),
      ),
    );
  }
}

class _Hero extends StatelessWidget {
  const _Hero({required this.employer});
  final bool employer;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth;
        final artSize = (width * .38).clamp(92.0, 174.0);
        return Padding(
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      (employer ? l.plansForEmployer : l.plansForSeeker)
                          .toUpperCase(),
                      style: context.text.labelSmall?.copyWith(
                        fontWeight: FontWeight.w800,
                        letterSpacing: 1.1,
                        color: const Color(0xFFFF93C6),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Text(
                      employer
                          ? l.plansSubtitleEmployer
                          : l.plansSubtitleSeeker,
                      style: context.text.displayMedium?.copyWith(
                        fontSize: (width * .09).clamp(25.0, 44.0),
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
              ),
              JzFadeSlideIn(
                dy: 12,
                scaleFrom: .94,
                child: CustomPaint(
                  size: Size.square(artSize),
                  painter: const PlanArt(),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
